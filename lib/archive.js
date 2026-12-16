/**
 * Archive primitives for the WebDAV backup plugin.
 *
 * The backup container is a gzip-compressed POSIX tar file. A manifest.json
 * describes every payload entry with its SHA-256, and an optional AES-256-GCM
 * layer (scrypt-derived key) protects archives that contain credentials.
 * Everything is implemented with Node built-ins; no third-party dependency is
 * required at runtime.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

/** Default safety limits for one archive. */
export const ARCHIVE_LIMITS = Object.freeze({
  maxCompressedBytes: 512 * 1024 * 1024,
  maxUncompressedBytes: 1024 * 1024 * 1024,
  maxEntries: 200_000,
  maxPathBytes: 4096,
});

const ENCRYPTION_MAGIC = Buffer.from('DSHBAK1\0', 'ascii');
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const SCRYPT_OPTIONS = Object.freeze({ N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });

/** Error carrying a stable machine-readable code. */
export class ArchiveError extends Error {
  /**
   * @param {string} code - stable error code.
   * @param {string} message - human readable message.
   */
  constructor(code, message) {
    super(message);
    this.name = 'ArchiveError';
    this.code = code;
  }
}

/**
 * Lowercase hex SHA-256 of a buffer.
 * @param {Buffer|Uint8Array} buffer - data to hash.
 * @returns {string} hex digest.
 */
export function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

/**
 * Reject absolute, traversing and otherwise unsafe relative paths.
 * @param {unknown} value - candidate path using `/` separators.
 * @param {string} [label] - field name used in the error message.
 * @returns {string} the validated path.
 */
export function assertSafeRelativePath(value, label = '路径') {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ArchiveError('unsafe-path', `${label}为空或格式不正确。`);
  }
  if (Buffer.byteLength(value, 'utf8') > ARCHIVE_LIMITS.maxPathBytes) {
    throw new ArchiveError('unsafe-path', `${label}过长。`);
  }
  if (value.includes('\0') || value.includes('\\')) {
    throw new ArchiveError('unsafe-path', `${label}包含非法字符：${JSON.stringify(value)}`);
  }
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value) || value.startsWith('~')) {
    throw new ArchiveError('unsafe-path', `${label}必须是相对路径：${value}`);
  }
  const segments = value.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new ArchiveError('unsafe-path', `${label}包含非法路径片段：${value}`);
    }
    if (/[\u0000-\u001f\u007f]/.test(segment)) {
      throw new ArchiveError('unsafe-path', `${label}包含控制字符。`);
    }
  }
  return value;
}

/**
 * Validate the syntactic form of a symlink target stored in a backup: it must
 * be relative, use forward slashes and contain no control characters. Callers
 * with a location context (manifest validation and restore) additionally
 * resolve the target and require it to stay inside node_modules.
 * @param {unknown} value - link target.
 * @param {string} [label] - field name for errors.
 * @returns {string} normalized target.
 */
export function assertSafeLinkTarget(value, label = '符号链接目标') {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ArchiveError('unsafe-link', `${label}为空。`);
  }
  if (value.includes('\0') || value.includes('\\') || value.startsWith('/') || /^[A-Za-z]:/.test(value)) {
    throw new ArchiveError('unsafe-link', `${label}必须是归档内的相对路径。`);
  }
  for (const part of value.split('/')) {
    if (part === '' || part === '.') continue;
    if (/[\u0000-\u001f\u007f]/u.test(part)) throw new ArchiveError('unsafe-link', `${label}包含控制字符。`);
  }
  return value;
}

function writeText(buffer, text, offset, length) {
  const bytes = Buffer.from(text, 'utf8');
  bytes.copy(buffer, offset, 0, Math.min(bytes.length, length));
}

function writeOctal(buffer, value, offset, length) {
  const text = Math.max(0, Math.floor(value)).toString(8);
  if (text.length > length - 1) throw new ArchiveError('tar-too-large', '文件大小超出 tar 格式上限。');
  buffer.write(text.padStart(length - 1, '0') + '\0', offset, length, 'ascii');
}

function makeHeader({ name, size = 0, mode = 0o644, type = '0', linkname = '', mtime = 0 }) {
  const header = Buffer.alloc(512, 0);
  writeText(header, name, 0, 100);
  writeOctal(header, mode & 0o777, 100, 8);
  writeOctal(header, 0, 108, 8);
  writeOctal(header, 0, 116, 8);
  writeOctal(header, size, 124, 12);
  writeOctal(header, mtime, 136, 12);
  header.fill(0x20, 148, 156);
  header.write(type, 156, 1, 'ascii');
  writeText(header, linkname, 157, 100);
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  header.write('0000000\0', 329, 8, 'ascii');
  header.write('0000000\0', 337, 8, 'ascii');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  return header;
}

function padTo512(length) {
  const remainder = length % 512;
  return remainder === 0 ? 0 : 512 - remainder;
}

function longEntry(type, value) {
  const data = Buffer.from(value + '\0', 'utf8');
  const header = makeHeader({ name: type === 'L' ? '././@LongLink' : '././@LongLink', size: data.length, mode: 0o644, type });
  return Buffer.concat([header, data, Buffer.alloc(padTo512(data.length), 0)]);
}

function appendEntry(chunks, entry) {
  const nameBytes = Buffer.byteLength(entry.path, 'utf8');
  const linkBytes = Buffer.byteLength(entry.linkTarget ?? '', 'utf8');
  if (nameBytes > 100) chunks.push(longEntry('L', entry.path));
  if (entry.type === 'symlink' && linkBytes > 100) chunks.push(longEntry('K', entry.linkTarget));
  const header = makeHeader({
    name: entry.path,
    size: entry.type === 'file' ? entry.data.length : 0,
    mode: entry.mode,
    type: entry.type === 'symlink' ? '2' : '0',
    linkname: entry.type === 'symlink' ? entry.linkTarget : '',
    mtime: entry.mtime,
  });
  chunks.push(header);
  if (entry.type === 'file') {
    chunks.push(entry.data);
    const padding = padTo512(entry.data.length);
    if (padding > 0) chunks.push(Buffer.alloc(padding, 0));
  }
}

/**
 * Pack entries into a gzip-compressed tar archive.
 * @param {Array<{path: string, type: 'file'|'symlink', data?: Buffer, linkTarget?: string, mode?: number, mtime?: number}>} entries - entries in write order.
 * @returns {Promise<Buffer>} gzip bytes.
 */
export async function packTarGz(entries) {
  const chunks = [];
  let total = 0;
  for (const entry of entries) {
    // Callers pass the complete archive path (`manifest.json` or `data/...`).
    assertSafeRelativePath(entry.path, '归档条目');
    if (entry.type === 'file') {
      if (!Buffer.isBuffer(entry.data)) throw new ArchiveError('invalid-entry', `归档条目缺少数据：${entry.path}`);
      total += entry.data.length;
      if (total > ARCHIVE_LIMITS.maxUncompressedBytes) {
        throw new ArchiveError('archive-too-large', '备份内容超过 1 GiB 上限，已取消。');
      }
    } else if (entry.type === 'symlink') {
      assertSafeLinkTarget(entry.linkTarget, `符号链接 ${entry.path} 的目标`);
    } else {
      throw new ArchiveError('invalid-entry', `不支持的归档条目类型：${String(entry.type)}`);
    }
    appendEntry(chunks, entry);
  }
  chunks.push(Buffer.alloc(1024, 0));
  const tar = Buffer.concat(chunks);
  return gzip(tar, { level: 6 });
}

function parseTarHeader(header) {
  const rawName = header.subarray(0, 100);
  const nameEnd = rawName.indexOf(0);
  let name = rawName.subarray(0, nameEnd === -1 ? rawName.length : nameEnd).toString('utf8');
  const prefixRaw = header.subarray(345, 500);
  const prefixEnd = prefixRaw.indexOf(0);
  const prefix = prefixEnd === -1 ? prefixRaw.toString('utf8') : prefixRaw.subarray(0, prefixEnd).toString('utf8');
  if (prefix !== '' && header.subarray(257, 262).toString('ascii') === 'ustar') name = `${prefix}/${name}`;
  const type = String.fromCharCode(header[156] === 0 ? 0x30 : header[156]);
  const sizeText = header.subarray(124, 136).toString('ascii').replace(/\0.*$/u, '').trim();
  const size = sizeText === '' ? 0 : Number.parseInt(sizeText, 8);
  const modeText = header.subarray(100, 108).toString('ascii').replace(/\0.*$/u, '').trim();
  const mode = modeText === '' ? 0o644 : Number.parseInt(modeText, 8);
  const rawLink = header.subarray(157, 257);
  const linkEnd = rawLink.indexOf(0);
  const linkname = rawLink.subarray(0, linkEnd === -1 ? rawLink.length : linkEnd).toString('utf8');
  return { name, type, size, mode, linkname };
}

/**
 * Unpack a gzip-compressed tar archive in memory.
 * @param {Buffer} gz - gzip bytes.
 * @param {{maxUncompressedBytes?: number, maxEntries?: number}} [limits] - safety limits.
 * @returns {Promise<Map<string, {type: 'file'|'symlink', data: Buffer, linkTarget?: string, mode: number}>>} entries keyed by archive path.
 */
export async function unpackTarGz(gz, limits = {}) {
  const maxUncompressedBytes = limits.maxUncompressedBytes ?? ARCHIVE_LIMITS.maxUncompressedBytes;
  const maxEntries = limits.maxEntries ?? ARCHIVE_LIMITS.maxEntries;
  let tar;
  try {
    tar = await gunzip(gz, { maxOutputLength: maxUncompressedBytes });
  } catch (error) {
    const code = error && typeof error === 'object' ? error.code : '';
    if (code === 'ERR_BUFFER_TOO_LARGE') {
      throw new ArchiveError('archive-too-large', '备份解压后超过大小上限，已拒绝处理。');
    }
    throw new ArchiveError('corrupt-archive', '备份文件已损坏或不是有效的 gzip 压缩包。');
  }
  const entries = new Map();
  let offset = 0;
  let count = 0;
  let total = 0;
  let longName = null;
  let longLink = null;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    offset += 512;
    if (header.every((byte) => byte === 0)) break;
    const storedText = header.subarray(148, 156).toString('ascii').replace(/\0.*$/u, '').trim();
    const stored = Number.parseInt(storedText === '' ? '0' : storedText, 8);
    let sum = 0;
    for (let index = 0; index < 512; index += 1) {
      sum += index >= 148 && index < 156 ? 0x20 : header[index];
    }
    if (!Number.isFinite(stored) || stored !== sum) {
      throw new ArchiveError('corrupt-archive', '备份文件已损坏：tar 头部校验和不匹配。');
    }
    const parsed = parseTarHeader(header);
    if (!Number.isFinite(parsed.size) || parsed.size < 0) {
      throw new ArchiveError('corrupt-archive', '备份文件已损坏：条目大小无效。');
    }
    if (offset + parsed.size > tar.length) {
      throw new ArchiveError('corrupt-archive', '备份文件已损坏：条目数据不完整。');
    }
    const data = tar.subarray(offset, offset + parsed.size);
    offset += parsed.size + padTo512(parsed.size);
    if (parsed.type === 'L') {
      longName = data.toString('utf8').replace(/\0+$/u, '');
      continue;
    }
    if (parsed.type === 'K') {
      longLink = data.toString('utf8').replace(/\0+$/u, '');
      continue;
    }
    const name = longName ?? parsed.name;
    const linkname = longLink ?? parsed.linkname;
    longName = null;
    longLink = null;
    if (parsed.type === '5') continue;
    if (parsed.type !== '0' && parsed.type !== '2') {
      throw new ArchiveError('unsupported-archive', `备份包含不支持的 tar 条目类型（${parsed.type}），已拒绝处理。`);
    }
    assertSafeRelativePath(name, '归档条目');
    if (entries.has(name)) throw new ArchiveError('duplicate-entry', `备份包含重复条目：${name}`);
    count += 1;
    if (count > maxEntries) throw new ArchiveError('archive-too-large', '备份包含的条目过多，已拒绝处理。');
    if (parsed.type === '0') {
      total += data.length;
      if (total > maxUncompressedBytes) throw new ArchiveError('archive-too-large', '备份解压后超过大小上限，已拒绝处理。');
      entries.set(name, { type: 'file', data: Buffer.from(data), mode: parsed.mode });
    } else {
      assertSafeLinkTarget(linkname, `归档条目 ${name} 的链接目标`);
      entries.set(name, { type: 'symlink', data: Buffer.alloc(0), linkTarget: linkname, mode: parsed.mode });
    }
  }
  if (longName !== null || longLink !== null) {
    throw new ArchiveError('corrupt-archive', '备份文件已损坏：长文件名记录不完整。');
  }
  return entries;
}

/**
 * Encrypt a gzip archive with AES-256-GCM and a scrypt-derived key.
 * @param {Buffer} plain - gzip archive bytes.
 * @param {string} passphrase - non-empty passphrase.
 * @returns {Buffer} encrypted container.
 */
export function encryptArchive(plain, passphrase) {
  if (typeof passphrase !== 'string' || passphrase === '') throw new ArchiveError('passphrase-required', '未提供加密口令。');
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = scryptSync(passphrase, salt, KEY_BYTES, SCRYPT_OPTIONS);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(ENCRYPTION_MAGIC);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([ENCRYPTION_MAGIC, salt, iv, tag, ciphertext]);
}

/**
 * Decrypt an encrypted backup container.
 * @param {Buffer} container - encrypted bytes.
 * @param {string} passphrase - passphrase.
 * @returns {Buffer} gzip archive bytes.
 */
export function decryptArchive(container, passphrase) {
  if (typeof passphrase !== 'string' || passphrase === '') {
    throw new ArchiveError('passphrase-required', '该备份已加密，请先在配置里填写加密口令。');
  }
  const headerLength = ENCRYPTION_MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES;
  if (!Buffer.isBuffer(container) || container.length < headerLength || !container.subarray(0, ENCRYPTION_MAGIC.length).equals(ENCRYPTION_MAGIC)) {
    throw new ArchiveError('corrupt-archive', '加密备份头部无效或文件已损坏。');
  }
  let start = ENCRYPTION_MAGIC.length;
  const salt = container.subarray(start, start + SALT_BYTES); start += SALT_BYTES;
  const iv = container.subarray(start, start + IV_BYTES); start += IV_BYTES;
  const tag = container.subarray(start, start + TAG_BYTES); start += TAG_BYTES;
  const ciphertext = container.subarray(start);
  try {
    const key = scryptSync(passphrase, salt, KEY_BYTES, SCRYPT_OPTIONS);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(ENCRYPTION_MAGIC);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new ArchiveError('bad-passphrase', '加密口令不正确，或加密备份已损坏。');
  }
}

/**
 * Whether a buffer starts with the plugin's encryption magic.
 * @param {Buffer} buffer - candidate bytes.
 * @returns {boolean} true for an encrypted container.
 */
export function isEncryptedContainer(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= ENCRYPTION_MAGIC.length
    && buffer.subarray(0, ENCRYPTION_MAGIC.length).equals(ENCRYPTION_MAGIC);
}
