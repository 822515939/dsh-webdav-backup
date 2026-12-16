/**
 * Backup/restore service. The Host plugin's routes call this class; tests
 * instantiate it against isolated DSH homes and fake WebDAV servers.
 */
import { randomUUID } from 'node:crypto';
import {
  chmod, copyFile, lstat, mkdir, readFile, readdir, realpath, rename, rm, stat, symlink, unlink, writeFile, appendFile,
} from 'node:fs/promises';
import path from 'node:path';
import {
  ArchiveError, assertSafeLinkTarget, assertSafeRelativePath, decryptArchive, encryptArchive, isEncryptedContainer,
  packTarGz, sha256Hex, unpackTarGz,
} from './archive.js';
import {
  WebDavClient, WebDavError, normalizeBaseUrl, normalizeRemoteDir,
} from './webdav.js';

export const BACKUP_FORMAT = 'dsh-webdav-backup';
export const MANIFEST_VERSION = 1;
export const PLUGIN_VERSION = '1.0.0';
const MAX_ROOT_FILE_BYTES = 5 * 1024 * 1024;
const MAX_KEYBINDINGS_BYTES = 2 * 1024 * 1024;
const MAX_BROWSER_PREFS_BYTES = 512 * 1024;
const MAX_NODE_FILE_BYTES = 256 * 1024 * 1024;
const VALIDATION_TTL_MS = 10 * 60 * 1000;
const MAX_LOG_ENTRIES = 400;

const PROFILE_CONTROL_FILES = ['package.json', 'cordis.patch.yml', 'cordis.yml', 'pnpm-workspace.yaml', 'pnpm-lock.yaml'];
const PLUGIN_ROLE_FILES = new Set(['package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml']);

/** Error carrying a stable machine-readable code and a Chinese user-facing message. */
export class ServiceError extends Error {
  /**
   * @param {string} code - stable error code.
   * @param {string} message - user-facing message.
   */
  constructor(code, message) {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
  }
}

/**
 * Turn a profile name into a safe file-name fragment.
 * @param {string} profile - profile name.
 * @returns {string} safe slug.
 */
export function sanitizeProfileSlug(profile) {
  const slug = String(profile ?? '').toLowerCase().replace(/[^a-z0-9_-]+/gu, '-').replace(/^-+|-+$/gu, '');
  return slug === '' ? 'profile' : slug.slice(0, 40);
}

function compactUtc(date) {
  return date.toISOString().replace(/[-:]/gu, '').replace(/\.\d{3}Z$/u, '').replace('T', '-');
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function versionPattern(profileSlug) {
  return new RegExp(`^dsh-${escapeRegExp(profileSlug)}-(\\d{8})-(\\d{6})(?:-(\\d+))?\\.tar\\.gz(\\.enc)?$`, 'u');
}

function parseVersionName(profileSlug, name) {
  const match = versionPattern(profileSlug).exec(String(name));
  if (match === null) return null;
  const [, date, time, suffixText, encExt] = match;
  const createdAt = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4, 6)}Z`;
  const suffix = suffixText === undefined ? 1 : Number.parseInt(suffixText, 10);
  return {
    name,
    timestamp: `${date}-${time}`,
    suffix,
    encrypted: encExt === '.enc',
    createdAt,
    sortKey: `${date}-${time}-${String(suffix).padStart(6, '0')}`,
  };
}

function maskSecret(value) {
  if (typeof value !== 'string' || value === '') return '';
  if (value.length <= 6) return '••••••';
  return `${value.slice(0, 2)}••••${value.slice(-2)}`;
}

function isInsidePath(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function describeFsError(error, action) {
  const code = error && typeof error === 'object' ? error.code : '';
  switch (code) {
    case 'EACCES':
    case 'EPERM':
      return `${action}：权限不足（${code}）。请检查目标文件是否被其他程序占用，或以有权限的账号运行 DeepSeek Harness。`;
    case 'EBUSY':
      return `${action}：文件正被占用（EBUSY）。请关闭占用该文件的程序后重试。`;
    case 'ENOSPC':
      return `${action}：本地磁盘空间不足（ENOSPC）。`;
    case 'ENOENT':
      return `${action}：文件或目录不存在（ENOENT）。`;
    case 'EEXIST':
      return `${action}：目标已存在且无法覆盖（EEXIST）。`;
    case 'EROFS':
      return `${action}：目标位于只读文件系统（EROFS）。`;
    default:
      return `${action}：${error instanceof Error ? error.message : String(error)}`;
  }
}

function normalizeBrowserPrefs(input) {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== 'object' || Array.isArray(input)) {
    throw new ServiceError('invalid-prefs', '浏览器快捷键数据格式不正确。');
  }
  const keybindings = input.keybindings;
  if (keybindings === undefined) return { keybindings: undefined };
  if (typeof keybindings !== 'object' || keybindings === null || typeof keybindings.present !== 'boolean' || typeof keybindings.value !== 'string') {
    throw new ServiceError('invalid-prefs', '浏览器快捷键数据格式不正确。');
  }
  if (Buffer.byteLength(keybindings.value, 'utf8') > MAX_BROWSER_PREFS_BYTES) {
    throw new ServiceError('invalid-prefs', '浏览器快捷键数据过大，无法写入备份。');
  }
  return { keybindings: { present: keybindings.present, value: keybindings.value } };
}

function expectedRole(profile, relativePath) {
  const prefix = `dsh-home/profiles/${profile}/`;
  if (!relativePath.startsWith(prefix)) return 'setting';
  const sub = relativePath.slice(prefix.length);
  if (PLUGIN_ROLE_FILES.has(sub) || sub.startsWith('node_modules/')) return 'plugin';
  return 'setting';
}

function isAllowedArchivePath(profile, relativePath) {
  if (relativePath === 'browser/localStorage-keybindings.json' || relativePath === 'userdata/keybindings.json') return true;
  if (!relativePath.startsWith('dsh-home/')) return false;
  const rest = relativePath.slice('dsh-home/'.length);
  if (rest === '') return false;
  if (rest.startsWith('profiles/')) {
    const prefix = `profiles/${profile}/`;
    return rest.startsWith(prefix) && rest.length > prefix.length;
  }
  // Only plain files at the DSH home root; never nested runtime directories.
  if (rest.includes('/')) return false;
  return rest !== 'dsh-webdav-backup.json';
}

function defaultConfig() {
  return {
    url: '',
    username: '',
    password: '',
    remoteDir: 'DeepSeekBackups',
    retention: 5,
    includeCredentials: false,
    includePlugins: true,
    encryptionPassphrase: '',
  };
}

function parseConfigRecord(raw) {
  const record = typeof raw === 'object' && raw !== null ? raw : {};
  const text = (value, fallback = '') => (typeof value === 'string' ? value : fallback);
  const retentionNumber = Number(record.retention);
  const retention = Number.isInteger(retentionNumber) && retentionNumber >= 1 && retentionNumber <= 100 ? retentionNumber : 5;
  let remoteDir = 'DeepSeekBackups';
  try {
    remoteDir = normalizeRemoteDir(record.remoteDir);
  } catch {
    remoteDir = 'DeepSeekBackups';
  }
  return {
    url: text(record.url).trim(),
    username: text(record.username),
    password: text(record.password),
    remoteDir,
    retention,
    includeCredentials: record.includeCredentials === true,
    includePlugins: record.includePlugins !== false,
    encryptionPassphrase: text(record.encryptionPassphrase),
  };
}

function normalizeDshVersionWarning(archiveVersion, currentVersion) {
  const parse = (value) => {
    const match = /^(\d+)\.(\d+)(?:\.(\d+))?/u.exec(String(value ?? ''));
    return match === null ? null : { major: Number(match[1]), minor: Number(match[2]) };
  };
  const from = parse(archiveVersion);
  const to = parse(currentVersion);
  if (from === null || to === null) return null;
  if (from.major !== to.major || from.minor !== to.minor) {
    return `备份由 DeepSeek Harness ${archiveVersion} 创建，当前运行版本为 ${currentVersion}；跨大版本恢复可能不兼容，请确认后再继续。`;
  }
  return null;
}

/**
 * Default Desktop userData directories that may hold keybindings.json. The
 * packaged Desktop app uses the `@deepseek-ai/dsh-desktop` Electron userData
 * directory; `dsh-desktop` is kept as a fallback for older builds.
 */
export function defaultKeybindingsCandidates(env = process.env) {
  if (typeof env.DSH_DESKTOP_USER_DATA === 'string' && env.DSH_DESKTOP_USER_DATA !== '') {
    return [path.join(env.DSH_DESKTOP_USER_DATA, 'keybindings.json')];
  }
  const home = env.USERPROFILE || env.HOME || '';
  if (process.platform === 'win32') {
    const roaming = env.APPDATA || (home === '' ? '' : path.join(home, 'AppData', 'Roaming'));
    return roaming === '' ? [] : [
      path.join(roaming, '@deepseek-ai', 'dsh-desktop', 'keybindings.json'),
      path.join(roaming, 'dsh-desktop', 'keybindings.json'),
    ];
  }
  if (process.platform === 'darwin') {
    return home === '' ? [] : [
      path.join(home, 'Library', 'Application Support', '@deepseek-ai', 'dsh-desktop', 'keybindings.json'),
      path.join(home, 'Library', 'Application Support', 'dsh-desktop', 'keybindings.json'),
    ];
  }
  const configHome = env.XDG_CONFIG_HOME || (home === '' ? '' : path.join(home, '.config'));
  return configHome === '' ? [] : [
    path.join(configHome, '@deepseek-ai', 'dsh-desktop', 'keybindings.json'),
    path.join(configHome, 'dsh-desktop', 'keybindings.json'),
  ];
}

/** Backup and restore service. */
export class BackupService {
  /**
   * @param {object} options - service paths and runtime facts.
   * @param {string} options.dshHome - DSH home directory (usually ~/.dsh).
   * @param {string} options.profile - profile name.
   * @param {string} [options.profileDir] - profile directory.
   * @param {string} [options.dshVersion] - running DSH version.
   * @param {string[]} [options.keybindingsCandidates] - Desktop keybindings candidate paths.
   * @param {Function} [options.fetchImpl] - fetch implementation (tests).
   * @param {number} [options.timeoutMs] - per-request timeout.
   */
  constructor(options) {
    if (typeof options?.dshHome !== 'string' || options.dshHome === '') throw new Error('dshHome is required');
    if (typeof options?.profile !== 'string' || options.profile === '') throw new Error('profile is required');
    this.dshHome = path.resolve(options.dshHome);
    this.profile = options.profile;
    this.profileSlug = sanitizeProfileSlug(options.profile);
    this.profileDir = path.resolve(options.profileDir ?? path.join(this.dshHome, 'profiles', this.profile));
    this.dshVersion = options.dshVersion || '0.0.0';
    this.extraFetch = options.fetchImpl;
    this.timeoutMs = options.timeoutMs;
    this.keybindingsCandidates = Array.isArray(options.keybindingsCandidates) && options.keybindingsCandidates.length > 0
      ? options.keybindingsCandidates
      : defaultKeybindingsCandidates();
    this.keybindingsTarget = this.keybindingsCandidates[0];
    this.configPath = path.join(this.dshHome, 'dsh-webdav-backup.json');
    this.dataDir = path.join(this.dshHome, 'webdav-backup');
    this.logFile = path.join(this.dataDir, 'logs', 'operations.log');
    this.preRestoreDir = path.join(this.dataDir, 'pre-restore');
    this.tmpDir = path.join(this.dataDir, 'tmp');
    this._config = null;
    this._logs = [];
    this._logsLoaded = false;
    this._logChain = Promise.resolve();
    this._busy = false;
    this._tokens = new Map();
    this._versionRegex = versionPattern(this.profileSlug);
  }

  // ---------------------------------------------------------------- config

  async _loadConfig() {
    if (this._config !== null) return this._config;
    try {
      const raw = await readFile(this.configPath, 'utf8');
      this._config = parseConfigRecord(JSON.parse(raw));
    } catch {
      this._config = defaultConfig();
    }
    return this._config;
  }

  async _saveConfig(next) {
    await mkdir(path.dirname(this.configPath), { recursive: true });
    const temporary = `${this.configPath}.${randomUUID()}.tmp`;
    await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    try {
      await chmod(temporary, 0o600).catch(() => {});
    } catch {
      /* best effort on filesystems without POSIX modes */
    }
    await rename(temporary, this.configPath);
    await chmod(this.configPath, 0o600).catch(() => {});
    this._config = next;
  }

  _applyDraft(current, draft) {
    if (draft === undefined || draft === null) return { ...current };
    if (typeof draft !== 'object' || Array.isArray(draft)) throw new ServiceError('invalid-config', '配置请求格式不正确。');
    const next = { ...current };
    try {
      if (typeof draft.url === 'string') {
        next.url = draft.url.trim() === '' ? '' : normalizeBaseUrl(draft.url);
      }
      if (typeof draft.username === 'string') next.username = draft.username;
      // A blank password keeps the saved one; clearPassword removes it.
      if (typeof draft.password === 'string' && draft.password !== '') next.password = draft.password;
      if (draft.clearPassword === true) next.password = '';
      if (draft.remoteDir !== undefined) next.remoteDir = normalizeRemoteDir(draft.remoteDir);
      if (draft.retention !== undefined) {
        const retention = Number(draft.retention);
        if (!Number.isInteger(retention) || retention < 1 || retention > 100) {
          throw new ServiceError('invalid-config', '保留份数必须是 1 到 100 之间的整数。');
        }
        next.retention = retention;
      }
      if (typeof draft.includeCredentials === 'boolean') next.includeCredentials = draft.includeCredentials;
      if (typeof draft.includePlugins === 'boolean') next.includePlugins = draft.includePlugins;
      // A blank passphrase keeps the saved one; clearEncryptionPassphrase removes it.
      if (typeof draft.encryptionPassphrase === 'string' && draft.encryptionPassphrase !== '') next.encryptionPassphrase = draft.encryptionPassphrase;
      if (draft.clearEncryptionPassphrase === true) next.encryptionPassphrase = '';
    } catch (error) {
      if (error instanceof WebDavError) throw new ServiceError(error.code, error.message);
      throw error;
    }
    return next;
  }

  /**
   * Save configuration fields supplied by the UI. Omitted fields stay unchanged.
   * @param {object} draft - partial configuration.
   * @returns {Promise<object>} public configuration view.
   */
  async saveConfig(draft) {
    try {
      const current = await this._loadConfig();
      const next = this._applyDraft(current, draft);
      await this._saveConfig(next);
      await this._log('config', 'ok', 'WebDAV 配置已保存。');
      return await this.view();
    } catch (error) {
      const normalized = this._normalizeError(error);
      await this._log('config', 'error', normalized.message);
      throw normalized;
    }
  }

  /**
   * Public configuration view; passwords and passphrases are never returned.
   * @returns {Promise<object>} view model for the settings panel.
   */
  async view() {
    const cfg = await this._loadConfig();
    return {
      configured: cfg.url !== '',
      url: cfg.url,
      username: cfg.username,
      hasPassword: cfg.password !== '',
      passwordMasked: maskSecret(cfg.password),
      remoteDir: cfg.remoteDir,
      retention: cfg.retention,
      includeCredentials: cfg.includeCredentials,
      includePlugins: cfg.includePlugins,
      hasEncryptionPassphrase: cfg.encryptionPassphrase !== '',
      configPath: this.configPath,
      dshHome: this.dshHome,
      profile: this.profile,
      profileDir: this.profileDir,
      keybindingsTarget: this.keybindingsTarget,
      logPath: this.logFile,
      preRestoreDir: this.preRestoreDir,
      version: PLUGIN_VERSION,
      dshVersion: this.dshVersion,
      backupNamePattern: `dsh-${this.profileSlug}-<时间戳>.tar.gz`,
    };
  }

  // ----------------------------------------------------------------- utils

  _requireConfigured(cfg) {
    if (cfg.url === '') throw new ServiceError('not-configured', '尚未配置 WebDAV：请先填写 WebDAV 地址并保存。');
  }

  _clientFor(cfg) {
    try {
      return new WebDavClient({
        url: cfg.url,
        username: cfg.username,
        password: cfg.password,
        timeoutMs: this.timeoutMs,
        fetchImpl: this.extraFetch,
      });
    } catch (error) {
      if (error instanceof WebDavError) throw new ServiceError(error.code, error.message);
      throw error;
    }
  }

  _segments(cfg) {
    return cfg.remoteDir === '' ? [] : cfg.remoteDir.split('/');
  }

  _fingerprint(cfg) {
    return sha256Hex(Buffer.from(JSON.stringify([cfg.url, cfg.username, cfg.password, cfg.remoteDir, cfg.encryptionPassphrase]), 'utf8'));
  }

  _knownVersion(version) {
    if (typeof version !== 'string' || !this._versionRegex.test(version)) {
      throw new ServiceError('invalid-version', '备份版本名称无效。');
    }
    return version;
  }

  _normalizeError(error) {
    if (error instanceof ServiceError) return error;
    if (error instanceof WebDavError) return new ServiceError(error.code, error.message);
    if (error instanceof ArchiveError) return new ServiceError(error.code, `备份校验失败：${error.message}`);
    const code = error && typeof error === 'object' ? error.code : '';
    if (typeof code === 'string' && code !== '') {
      return new ServiceError('file-error', describeFsError(error, '文件操作失败'));
    }
    return new ServiceError('internal', error instanceof Error ? error.message : String(error));
  }

  async _runExclusive(operation) {
    if (this._busy) throw new ServiceError('busy', '已有备份、校验或恢复操作正在进行，请稍候再试。');
    this._busy = true;
    try {
      return await operation();
    } finally {
      this._busy = false;
    }
  }

  // ------------------------------------------------------------------ logs

  async _loadLogs() {
    if (this._logsLoaded) return;
    this._logsLoaded = true;
    try {
      const text = await readFile(this.logFile, 'utf8');
      const entries = [];
      for (const line of text.split(/\r?\n/u)) {
        if (line.trim() === '') continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed !== null && typeof parsed === 'object') entries.push(parsed);
        } catch {
          /* skip a torn line */
        }
      }
      this._logs = entries.slice(-MAX_LOG_ENTRIES);
    } catch {
      this._logs = [];
    }
  }

  async _log(action, status, message, extra = {}) {
    await this._loadLogs();
    const entry = { id: randomUUID(), time: new Date().toISOString(), action, status, message, ...extra };
    this._logs.push(entry);
    if (this._logs.length > MAX_LOG_ENTRIES) this._logs.splice(0, this._logs.length - MAX_LOG_ENTRIES);
    this._logChain = this._logChain.then(async () => {
      try {
        await mkdir(path.dirname(this.logFile), { recursive: true });
        await appendFile(this.logFile, `${JSON.stringify(entry)}\n`, 'utf8');
      } catch {
        /* logging must never make an operation fail */
      }
    });
    await this._logChain;
    return entry;
  }

  /**
   * Recent log entries, newest first.
   * @param {number} [limit] - maximum entries.
   * @returns {Promise<object[]>} log entries.
   */
  async getLogs(limit = 100) {
    await this._loadLogs();
    const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, MAX_LOG_ENTRIES) : 100;
    return [...this._logs].slice(-safeLimit).reverse();
  }

  // ------------------------------------------------------- connection test

  /**
   * Test the connection using saved settings plus optional unsaved drafts.
   * @param {object} [draft] - optional draft configuration fields.
   * @returns {Promise<object>} probe result and message.
   */
  async testConnection(draft) {
    try {
      const cfg = this._applyDraft(await this._loadConfig(), draft);
      this._requireConfigured(cfg);
      const client = this._clientFor(cfg);
      const probe = await client.test(this._segments(cfg));
      const message = probe.directoryExists
        ? '连接成功：WebDAV 服务器可访问，远程备份目录已存在。'
        : '连接成功：WebDAV 服务器可访问，远程备份目录会在首次备份时自动创建。';
      await this._log('test', 'ok', message);
      return { ...probe, message, remoteDir: cfg.remoteDir };
    } catch (error) {
      const normalized = this._normalizeError(error);
      await this._log('test', 'error', normalized.message);
      throw normalized;
    }
  }

  // ---------------------------------------------------------- snapshot build

  async _findKeybindingsSource() {
    for (const candidate of this.keybindingsCandidates) {
      try {
        const info = await lstat(candidate);
        if (info.isFile() && info.size <= MAX_KEYBINDINGS_BYTES) {
          this.keybindingsTarget = candidate;
          return candidate;
        }
      } catch {
        /* try next candidate */
      }
    }
    return null;
  }

  _payloadFor(relativePath, role, type, options = {}) {
    return {
      rel: relativePath,
      role,
      type,
      data: type === 'file' ? options.data : undefined,
      linkTarget: type === 'symlink' ? options.linkTarget : undefined,
      mode: options.mode ?? (type === 'symlink' ? 0o777 : 0o644),
    };
  }

  async _addFileFromDisk(payload, absolutePath, relativePath, role) {
    try {
      const info = await lstat(absolutePath);
      if (!info.isFile()) return false;
      if (info.size > MAX_ROOT_FILE_BYTES && role === 'setting') {
        throw new ServiceError('file-too-large', `设置文件过大，无法备份：${relativePath}（上限 5 MiB）。`);
      }
      const data = await readFile(absolutePath);
      payload.push(this._payloadFor(relativePath, role, 'file', { data, mode: info.mode & 0o777 }));
      return true;
    } catch (error) {
      if (error && typeof error === 'object' && error.code === 'ENOENT') return false;
      throw error;
    }
  }

  async _collectNodeModulesPayload() {
    const payload = [];
    const root = path.join(this.profileDir, 'node_modules');
    let rootReal;
    try {
      const info = await lstat(root);
      if (!info.isDirectory() && !info.isSymbolicLink()) return payload;
      rootReal = await realpath(root);
    } catch (error) {
      if (error && typeof error === 'object' && error.code === 'ENOENT') return payload;
      throw error;
    }
    const visited = new Set();
    const prefix = `dsh-home/profiles/${this.profile}/node_modules/`;
    const walk = async (absoluteDir, relativeDir) => {
      const real = await realpath(absoluteDir);
      if (visited.has(real)) return;
      visited.add(real);
      const entries = await readdir(absoluteDir, { withFileTypes: true });
      entries.sort((left, right) => left.name.localeCompare(right.name));
      for (const entry of entries) {
        const absolute = path.join(absoluteDir, entry.name);
        const relative = relativeDir === '' ? entry.name : `${relativeDir}/${entry.name}`;
        let info;
        try {
          info = await lstat(absolute);
        } catch {
          continue; // vanished while scanning
        }
        if (info.isSymbolicLink()) {
          let targetReal;
          try {
            targetReal = await realpath(absolute);
          } catch {
            continue; // broken link cannot be restored meaningfully
          }
          if (isInsidePath(rootReal, targetReal)) {
            const parentReal = await realpath(path.dirname(absolute));
            const linkTarget = path.relative(parentReal, targetReal).split(path.sep).join('/');
            if (linkTarget === '') continue;
            payload.push(this._payloadFor(`${prefix}${relative}`, 'plugin', 'symlink', { linkTarget }));
          } else {
            // A linked plugin outside node_modules (for example a local checkout)
            // is dereferenced so the backup does not depend on its original path.
            let targetStat;
            try {
              targetStat = await stat(absolute);
            } catch {
              continue;
            }
            if (targetStat.isDirectory()) {
              await walk(absolute, relative);
            } else if (targetStat.isFile()) {
              if (targetStat.size > MAX_NODE_FILE_BYTES) throw new ServiceError('file-too-large', `插件文件过大，无法备份：${relative}`);
              const data = await readFile(absolute);
              payload.push(this._payloadFor(`${prefix}${relative}`, 'plugin', 'file', { data, mode: targetStat.mode & 0o777 }));
            }
          }
        } else if (info.isDirectory()) {
          await walk(absolute, relative);
        } else if (info.isFile()) {
          if (info.size > MAX_NODE_FILE_BYTES) throw new ServiceError('file-too-large', `插件文件过大，无法备份：${relative}`);
          const data = await readFile(absolute);
          payload.push(this._payloadFor(`${prefix}${relative}`, 'plugin', 'file', { data, mode: info.mode & 0o777 }));
        }
      }
    };
    await walk(root, '');
    return payload;
  }

  async _buildSnapshot({ includeCredentials, includePlugins, encryptionPassphrase, browserPrefs, createdAt = new Date() }) {
    const payload = [];
    const profilePrefix = `dsh-home/profiles/${this.profile}/`;
    let nodeModulesDirPresent = false;
    try {
      const info = await lstat(path.join(this.profileDir, 'node_modules'));
      nodeModulesDirPresent = info.isDirectory() || info.isSymbolicLink();
    } catch {
      nodeModulesDirPresent = false;
    }
    const pluginFilesIncluded = includePlugins === true && nodeModulesDirPresent;

    // 1. Profile configuration files. Plugin-list/lock files follow the plugin option.
    for (const name of PROFILE_CONTROL_FILES) {
      if (PLUGIN_ROLE_FILES.has(name) && !pluginFilesIncluded) continue;
      await this._addFileFromDisk(payload, path.join(this.profileDir, name), `${profilePrefix}${name}`, PLUGIN_ROLE_FILES.has(name) ? 'plugin' : 'setting');
    }

    // 2. DSH home root settings files (never this plugin's own WebDAV secret config).
    let homeEntries = [];
    try {
      homeEntries = await readdir(this.dshHome, { withFileTypes: true });
    } catch {
      homeEntries = [];
    }
    homeEntries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of homeEntries) {
      if (!entry.isFile()) continue;
      const name = entry.name;
      if (name === 'dsh-webdav-backup.json') continue;
      if (name.startsWith('.dshw-') && name.endsWith('.json')) continue;
      if (name.startsWith('.credentials')) {
        if (!includeCredentials) continue;
        if (name !== '.credentials.yaml') continue;
      }
      if (/\.log$/iu.test(name) || /\.bak(?:-|$)/iu.test(name) || name.endsWith('.imported')) continue;
      if (!/\.(json|ya?ml)$/iu.test(name)) continue;
      // Root-level JSON files hold plugin state and sometimes bearer tokens
      // (for example dsh-mt-mcp.json). When credentials are excluded, skip them
      // instead of guessing from their names. YAML config remains the settings.
      if (!includeCredentials && /\.json$/iu.test(name)) continue;
      const absolute = path.join(this.dshHome, name);
      let info;
      try {
        info = await lstat(absolute);
      } catch {
        continue;
      }
      if (!info.isFile()) continue;
      if (info.size > MAX_ROOT_FILE_BYTES) continue;
      await this._addFileFromDisk(payload, absolute, `dsh-home/${name}`, 'setting');
    }

    // 3. Desktop keybindings.json (when this installation has one).
    const keybindingsSource = await this._findKeybindingsSource();
    if (keybindingsSource !== null) {
      await this._addFileFromDisk(payload, keybindingsSource, 'userdata/keybindings.json', 'setting');
    }

    // 4. Browser localStorage keybindings supplied by the settings panel.
    const prefs = normalizeBrowserPrefs(browserPrefs);
    if (prefs !== undefined && prefs.keybindings !== undefined) {
      const data = Buffer.from(`${JSON.stringify({ keybindings: prefs.keybindings }, null, 2)}\n`, 'utf8');
      payload.push(this._payloadFor('browser/localStorage-keybindings.json', 'setting', 'file', { data, mode: 0o600 }));
    }

    // 5. Installed plugin packages and their dependencies.
    if (pluginFilesIncluded) {
      const nodePayload = await this._collectNodeModulesPayload();
      payload.push(...nodePayload);
    }

    payload.sort((left, right) => left.rel.localeCompare(right.rel));
    const totalBytes = payload.reduce((sum, item) => sum + (item.type === 'file' ? item.data.length : 0), 0);
    if (totalBytes > 1024 * 1024 * 1024) throw new ServiceError('archive-too-large', '备份内容超过 1 GiB 上限，已取消。');

    let pluginNames = [];
    if (pluginFilesIncluded) {
      try {
        const packageText = await readFile(path.join(this.profileDir, 'package.json'), 'utf8');
        const parsed = JSON.parse(packageText);
        if (parsed && typeof parsed === 'object' && parsed.dependencies && typeof parsed.dependencies === 'object') {
          pluginNames = Object.keys(parsed.dependencies).sort();
        }
      } catch {
        pluginNames = [];
      }
    }

    const files = payload.map((item) => {
      const record = {
        path: item.rel,
        role: item.role,
        type: item.type,
        size: item.type === 'file' ? item.data.length : 0,
        mode: item.mode,
      };
      if (item.type === 'file') record.sha256 = sha256Hex(item.data);
      else record.linkTarget = item.linkTarget;
      return record;
    });
    const summary = {
      files: files.length,
      regularFiles: payload.filter((item) => item.type === 'file').length,
      symlinks: payload.filter((item) => item.type === 'symlink').length,
      bytes: totalBytes,
      includesCredentials: payload.some((item) => item.rel === 'dsh-home/.credentials.yaml'),
      includesPlugins: payload.some((item) => item.role === 'plugin'),
      nodeModulesPresent: payload.some((item) => item.rel.startsWith(`${profilePrefix}node_modules/`)),
      includesBrowserPrefs: payload.some((item) => item.rel === 'browser/localStorage-keybindings.json'),
      includesKeybindings: payload.some((item) => item.rel === 'userdata/keybindings.json'),
      browserKeybindingsPresent: prefs?.keybindings?.present === true,
    };
    const manifest = {
      format: BACKUP_FORMAT,
      manifestVersion: MANIFEST_VERSION,
      createdAt: createdAt.toISOString(),
      dshVersion: this.dshVersion,
      profile: this.profile,
      platform: process.platform,
      options: {
        includeCredentials: includeCredentials === true,
        includePlugins: pluginFilesIncluded,
        encrypted: typeof encryptionPassphrase === 'string' && encryptionPassphrase !== '',
      },
      plugins: pluginNames,
      summary,
      files,
    };

    const archiveEntries = [{
      path: 'manifest.json',
      type: 'file',
      data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'),
      mode: 0o600,
      mtime: Math.floor(createdAt.getTime() / 1000),
    }];
    for (const item of payload) {
      archiveEntries.push({
        path: `data/${item.rel}`,
        type: item.type,
        data: item.data,
        linkTarget: item.linkTarget,
        mode: item.mode,
        mtime: Math.floor(createdAt.getTime() / 1000),
      });
    }
    let archive = await packTarGz(archiveEntries);
    const encrypted = typeof encryptionPassphrase === 'string' && encryptionPassphrase !== '';
    if (encrypted) archive = encryptArchive(archive, encryptionPassphrase);
    if (archive.length > 512 * 1024 * 1024) {
      throw new ServiceError('archive-too-large', '备份文件超过 512 MiB 上限，已取消。请减少插件文件或迁移部分插件后重试。');
    }
    return { archive, manifest, sha256: sha256Hex(archive), encrypted };
  }

  // ------------------------------------------------------- snapshot resolve

  _validateManifest(manifest, entries, archiveInfo) {
    if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
      throw new ServiceError('invalid-manifest', '备份清单格式不正确。');
    }
    if (manifest.format !== BACKUP_FORMAT) throw new ServiceError('invalid-manifest', '这不是由本插件生成的 DeepSeek 备份（format 不匹配）。');
    if (manifest.manifestVersion !== MANIFEST_VERSION) {
      throw new ServiceError('unsupported-version', `不支持的备份清单版本：${String(manifest.manifestVersion)}。`);
    }
    if (typeof manifest.profile !== 'string' || manifest.profile === '') throw new ServiceError('invalid-manifest', '备份清单缺少配置档案名称。');
    if (manifest.profile !== this.profile) {
      throw new ServiceError('profile-mismatch', `该备份属于配置档案“${manifest.profile}”，当前档案为“${this.profile}”，不能直接恢复。`);
    }
    if (typeof manifest.createdAt !== 'string' || Number.isNaN(Date.parse(manifest.createdAt))) {
      throw new ServiceError('invalid-manifest', '备份清单的创建时间无效。');
    }
    if (manifest.options === null || typeof manifest.options !== 'object') throw new ServiceError('invalid-manifest', '备份清单缺少选项信息。');
    if (manifest.options.encrypted !== archiveInfo.encrypted) {
      throw new ServiceError('invalid-manifest', '备份清单的加密标记与实际档案不一致。');
    }
    if (!Array.isArray(manifest.files)) throw new ServiceError('invalid-manifest', '备份清单缺少文件列表。');
    const prefix = `dsh-home/profiles/${this.profile}/`;
    const nmPrefix = `${prefix}node_modules/`;
    const seen = new Set();
    let bytes = 0;
    let regularFiles = 0;
    let symlinks = 0;
    let hasCredentials = false;
    let hasPlugins = false;
    let hasNodeModules = false;
    let hasBrowserPrefs = false;
    let hasKeybindings = false;
    for (const record of manifest.files) {
      if (record === null || typeof record !== 'object') throw new ServiceError('invalid-manifest', '备份文件清单包含无效条目。');
      let relative;
      try {
        relative = assertSafeRelativePath(record.path, '备份清单路径');
      } catch (error) {
        throw new ServiceError('unsafe-path', `备份校验失败：${error.message}`);
      }
      if (!isAllowedArchivePath(this.profile, relative)) {
        throw new ServiceError('unsafe-path', `备份清单包含不允许的路径：${relative}`);
      }
      if (seen.has(relative)) throw new ServiceError('invalid-manifest', `备份清单包含重复文件：${relative}`);
      seen.add(relative);
      const role = expectedRole(this.profile, relative);
      if (record.role !== role) throw new ServiceError('invalid-manifest', `备份清单中文件角色与路径不匹配：${relative}`);
      const entry = entries.get(`data/${relative}`);
      if (entry === undefined) throw new ServiceError('missing-file', `备份内容不完整，缺少文件：${relative}`);
      if (record.type !== entry.type) throw new ServiceError('invalid-manifest', `文件类型与清单不符：${relative}`);
      if (entry.type === 'file') {
        if (typeof record.sha256 !== 'string' || !/^[0-9a-f]{64}$/u.test(record.sha256)) {
          throw new ServiceError('invalid-manifest', `文件缺少有效的 SHA-256：${relative}`);
        }
        if (record.size !== entry.data.length) throw new ServiceError('integrity-failed', `文件大小与清单不符：${relative}`);
        if (sha256Hex(entry.data) !== record.sha256) throw new ServiceError('integrity-failed', `文件内容校验失败（SHA-256 不匹配）：${relative}`);
        bytes += entry.data.length;
        regularFiles += 1;
      } else {
        if (!relative.startsWith(nmPrefix)) throw new ServiceError('unsafe-link', `只有插件目录允许符号链接：${relative}`);
        let linkTarget;
        try {
          linkTarget = assertSafeLinkTarget(record.linkTarget, `符号链接 ${relative} 的目标`);
        } catch (error) {
          throw new ServiceError('unsafe-link', `备份校验失败：${error.message}`);
        }
        if (linkTarget !== entry.linkTarget) throw new ServiceError('integrity-failed', `符号链接目标与清单不符：${relative}`);
        const resolvedTarget = path.posix.normalize(path.posix.join(path.posix.dirname(relative), linkTarget));
        if (!resolvedTarget.startsWith(nmPrefix)) {
          throw new ServiceError('unsafe-link', `符号链接目标越出了插件目录：${relative} -> ${linkTarget}`);
        }
        symlinks += 1;
      }
      if (relative === 'dsh-home/.credentials.yaml') hasCredentials = true;
      if (relative === 'browser/localStorage-keybindings.json') hasBrowserPrefs = true;
      if (relative === 'userdata/keybindings.json') hasKeybindings = true;
      if (role === 'plugin') hasPlugins = true;
      if (relative.startsWith(nmPrefix)) hasNodeModules = true;
    }
    for (const key of entries.keys()) {
      if (key === 'manifest.json') continue;
      if (!key.startsWith('data/')) throw new ServiceError('invalid-manifest', `备份包含清单之外的条目：${key}`);
      const relative = key.slice('data/'.length);
      if (!seen.has(relative)) throw new ServiceError('invalid-manifest', `备份包含清单之外的文件：${relative}`);
    }
    const summary = manifest.summary;
    if (summary === null || typeof summary !== 'object') throw new ServiceError('invalid-manifest', '备份清单缺少摘要信息。');
    if (summary.files !== manifest.files.length || summary.regularFiles !== regularFiles || summary.symlinks !== symlinks || summary.bytes !== bytes) {
      throw new ServiceError('invalid-manifest', '备份摘要与文件清单不一致。');
    }
    if (summary.includesCredentials !== hasCredentials || summary.includesPlugins !== hasPlugins
      || summary.nodeModulesPresent !== hasNodeModules || summary.includesBrowserPrefs !== hasBrowserPrefs
      || summary.includesKeybindings !== hasKeybindings) {
      throw new ServiceError('invalid-manifest', '备份摘要与文件清单不一致。');
    }
    if (manifest.options.includePlugins === true && hasPlugins && !seen.has(`${prefix}package.json`)) {
      throw new ServiceError('invalid-manifest', '备份包含插件文件但缺少插件列表（package.json）。');
    }

    let clientPrefs = null;
    const prefsEntry = entries.get('data/browser/localStorage-keybindings.json');
    if (prefsEntry !== undefined) {
      let parsed;
      try {
        parsed = JSON.parse(prefsEntry.data.toString('utf8'));
      } catch {
        throw new ServiceError('invalid-prefs', '备份中的浏览器快捷键数据已损坏。');
      }
      if (parsed === null || typeof parsed !== 'object' || parsed.keybindings === null || typeof parsed.keybindings !== 'object'
        || typeof parsed.keybindings.present !== 'boolean' || typeof parsed.keybindings.value !== 'string') {
        throw new ServiceError('invalid-prefs', '备份中的浏览器快捷键数据格式不正确。');
      }
      clientPrefs = { keybindings: { present: parsed.keybindings.present, value: parsed.keybindings.value } };
    }
    return { clientPrefs };
  }

  async _resolveSnapshot(archiveBuffer, cfg, versionName, expectedEncrypted) {
    let entries;
    let encrypted;
    let warnings = [];
    try {
      encrypted = expectedEncrypted === true || versionName.endsWith('.enc') || isEncryptedContainer(archiveBuffer);
      const gz = encrypted ? decryptArchive(archiveBuffer, cfg.encryptionPassphrase) : archiveBuffer;
      entries = await unpackTarGz(gz);
    } catch (error) {
      if (error instanceof ArchiveError) throw new ServiceError(error.code, `备份校验失败：${error.message}`);
      throw error;
    }
    const manifestEntry = entries.get('manifest.json');
    if (manifestEntry === undefined || manifestEntry.type !== 'file') {
      throw new ServiceError('invalid-manifest', '备份缺少 manifest.json，无法校验。');
    }
    let manifest;
    try {
      manifest = JSON.parse(manifestEntry.data.toString('utf8'));
    } catch {
      throw new ServiceError('invalid-manifest', '备份清单 manifest.json 已损坏。');
    }
    const { clientPrefs } = this._validateManifest(manifest, entries, { encrypted });
    const payload = new Map();
    for (const [key, value] of entries.entries()) {
      if (key.startsWith('data/')) payload.set(key.slice('data/'.length), value);
    }
    const versionWarning = normalizeDshVersionWarning(manifest.dshVersion, this.dshVersion);
    if (versionWarning !== null) warnings.push(versionWarning);
    return { manifest, payload, clientPrefs, encrypted, warnings };
  }

  // -------------------------------------------------------------- validation

  _pruneTokens() {
    const now = Date.now();
    for (const [token, entry] of this._tokens) {
      if (entry.expiresAt <= now) this._tokens.delete(token);
    }
  }

  /**
   * Download a backup, verify its checksums and contents, and issue a one-time
   * confirmation token. Nothing is modified on this machine.
   * @param {string} version - backup file name.
   * @returns {Promise<object>} validation summary and token.
   */
  async validateBackup(version) {
    try {
      return await this._runExclusive(async () => {
        const cfg = await this._loadConfig();
        this._requireConfigured(cfg);
        this._knownVersion(version);
        const client = this._clientFor(cfg);
        const segments = this._segments(cfg);
        const warnings = [];

        let meta = null;
        try {
          const text = await client.getText(segments, `${version}.meta.json`);
          try {
            meta = JSON.parse(text);
          } catch {
            warnings.push('远程元数据文件无法解析，已忽略（仍会完整校验备份本体）。');
          }
        } catch (error) {
          if (!(error instanceof WebDavError && error.code === 'not-found')) throw error;
        }

        const archive = await client.get(segments, version);
        let expectedSha = null;
        try {
          const sidecar = (await client.getText(segments, `${version}.sha256`)).trim();
          const parsed = /^([0-9a-fA-F]{64})(?:\s|\*|$)/u.exec(sidecar);
          if (parsed === null) throw new ServiceError('invalid-checksum', '远程 .sha256 校验文件格式不正确，无法验证备份完整性。');
          expectedSha = parsed[1].toLowerCase();
        } catch (error) {
          if (error instanceof WebDavError && error.code === 'not-found') {
            warnings.push('远程缺少 .sha256 校验文件，已改用备份内部清单校验完整性。');
          } else {
            throw error;
          }
        }
        const actualSha = sha256Hex(archive);
        if (expectedSha !== null && expectedSha !== actualSha) {
          throw new ServiceError('checksum-mismatch', '备份文件校验失败：SHA-256 与远程校验文件不一致，文件可能已损坏或被修改。');
        }

        const snapshot = await this._resolveSnapshot(archive, cfg, version, undefined);
        warnings.push(...snapshot.warnings);
        const manifest = snapshot.manifest;
        const token = randomUUID();
        this._pruneTokens();
        const expiresAt = Date.now() + VALIDATION_TTL_MS;
        this._tokens.set(token, {
          version,
          archive,
          sha256: actualSha,
          fingerprint: this._fingerprint(cfg),
          manifest,
          clientPrefs: snapshot.clientPrefs,
          expiresAt,
        });
        // Keep only the latest few validated archives in memory.
        while (this._tokens.size > 5) {
          const oldest = this._tokens.keys().next().value;
          if (oldest === undefined) break;
          this._tokens.delete(oldest);
        }
        await this._log('validate', 'ok', `校验通过：${version}（${manifest.summary.regularFiles} 个文件，${manifest.summary.symlinks} 个符号链接）。`, { version });
        return {
          token,
          version,
          createdAt: manifest.createdAt,
          dshVersion: manifest.dshVersion,
          profile: manifest.profile,
          options: manifest.options,
          summary: manifest.summary,
          plugins: manifest.plugins,
          warnings,
          expiresAt: new Date(expiresAt).toISOString(),
        };
      });
    } catch (error) {
      const normalized = this._normalizeError(error);
      await this._log('validate', 'error', normalized.message, { version: typeof version === 'string' ? version : '' });
      throw normalized;
    }
  }

  // ----------------------------------------------------------------- uploads

  _metaFor(manifest, sha256, encrypted) {
    return {
      format: BACKUP_FORMAT,
      manifestVersion: MANIFEST_VERSION,
      createdAt: manifest.createdAt,
      dshVersion: manifest.dshVersion,
      profile: manifest.profile,
      encrypted,
      sha256,
      size: manifest.summary.bytes,
      summary: manifest.summary,
      plugins: manifest.plugins,
      options: manifest.options,
    };
  }

  async _uploadBackup(cfg, snapshot, version) {
    const client = this._clientFor(cfg);
    const segments = this._segments(cfg);
    const sidecars = [`${version}.sha256`, `${version}.meta.json`];
    const meta = this._metaFor(snapshot.manifest, snapshot.sha256, snapshot.encrypted);
    const shaText = `${snapshot.sha256}  ${version}\n`;
    let uploadedMain = false;
    try {
      await client.put(segments, version, snapshot.archive);
      uploadedMain = true;
      await client.put(segments, `${version}.sha256`, Buffer.from(shaText, 'utf8'));
      await client.put(segments, `${version}.meta.json`, Buffer.from(`${JSON.stringify(meta, null, 2)}\n`, 'utf8'));
      // Confirm the small checksum sidecar round-trips; a truncated archive is
      // still caught by the full download during validation, but this catches
      // broken write paths immediately.
      const readBack = (await client.getText(segments, `${version}.sha256`)).trim();
      if (readBack !== shaText.trim()) {
        throw new ServiceError('upload-verify-failed', '上传后回读校验文件不一致，备份未通过验证。');
      }
      return meta;
    } catch (error) {
      if (uploadedMain) {
        await client.delete(segments, version).catch(() => {});
        for (const sidecar of sidecars) await client.delete(segments, sidecar).catch(() => {});
      }
      throw error;
    }
  }

  async _pruneRemote(cfg, keep) {
    const client = this._clientFor(cfg);
    const segments = this._segments(cfg);
    const items = (await client.list(segments)).filter((item) => !item.isCollection && this._versionRegex.test(item.name));
    items.sort((left, right) => {
      const a = parseVersionName(this.profileSlug, left.name);
      const b = parseVersionName(this.profileSlug, right.name);
      return (b?.sortKey ?? '').localeCompare(a?.sortKey ?? '');
    });
    const extras = items.slice(keep);
    const deleted = [];
    for (const extra of extras) {
      await client.delete(segments, extra.name);
      await client.delete(segments, `${extra.name}.sha256`).catch(() => {});
      await client.delete(segments, `${extra.name}.meta.json`).catch(() => {});
      deleted.push(extra.name);
    }
    return deleted;
  }

  // ---------------------------------------------------------------- backup

  /**
   * Build and upload a timestamped backup, then apply the retention policy.
   * @param {{browserPrefs?: object}} [options] - browser keybindings snapshot.
   * @returns {Promise<object>} backup result.
   */
  async backup(options = {}) {
    try {
      return await this._runExclusive(async () => {
        const cfg = await this._loadConfig();
        this._requireConfigured(cfg);
        const client = this._clientFor(cfg);
        const segments = this._segments(cfg);
        const now = new Date();
        const snapshot = await this._buildSnapshot({
          includeCredentials: cfg.includeCredentials,
          includePlugins: cfg.includePlugins,
          encryptionPassphrase: cfg.encryptionPassphrase,
          browserPrefs: options.browserPrefs,
          createdAt: now,
        });
        await client.ensureDirectory(segments);
        let existing = [];
        try {
          existing = (await client.list(segments)).filter((item) => !item.isCollection).map((item) => item.name);
        } catch (error) {
          if (!(error instanceof WebDavError)) throw error;
          // A listing failure before upload is not fatal; choose a unique suffix
          // defensively so a collision does not overwrite an existing backup.
        }
        const extension = snapshot.encrypted ? '.tar.gz.enc' : '.tar.gz';
        const timestamp = compactUtc(now);
        const baseName = `dsh-${this.profileSlug}-${timestamp}`;
        // Suffixes within one second must keep increasing even when older
        // versions were already pruned, otherwise a new encrypted backup could
        // sort older than an existing plaintext one and be pruned immediately.
        let nextSuffix = 1;
        for (const name of existing) {
          const parsedName = parseVersionName(this.profileSlug, name);
          if (parsedName !== null && parsedName.timestamp === timestamp) {
            nextSuffix = Math.max(nextSuffix, parsedName.suffix + 1);
          }
        }
        const versionBase = nextSuffix === 1 ? baseName : `${baseName}-${nextSuffix}`;
        const version = `${versionBase}${extension}`;

        await this._uploadBackup(cfg, snapshot, version);
        let pruned = [];
        const warnings = [];
        try {
          pruned = await this._pruneRemote(cfg, cfg.retention);
          if (pruned.length > 0) {
            await this._log('prune', 'ok', `按保留策略清理了 ${pruned.length} 份旧备份（保留最近 ${cfg.retention} 份）。`, { pruned: pruned.length });
          }
        } catch (error) {
          const normalized = this._normalizeError(error);
          warnings.push(`备份已上传，但清理旧版本失败：${normalized.message}`);
          await this._log('prune', 'error', normalized.message, { version });
        }
        if (snapshot.manifest.summary.includesCredentials && !snapshot.encrypted) {
          warnings.push('本次备份包含凭据与密钥，且未启用加密。请确认 WebDAV 服务器可信，建议设置加密口令后重新备份。');
        }
        await this._log(
          'backup',
          'ok',
          `备份成功：${version}（${snapshot.manifest.summary.regularFiles} 个文件，${(snapshot.archive.length / 1024 / 1024).toFixed(2)} MiB${snapshot.encrypted ? '，已加密' : ''}）。`,
          { version },
        );
        return {
          version,
          createdAt: snapshot.manifest.createdAt,
          sha256: snapshot.sha256,
          encrypted: snapshot.encrypted,
          summary: snapshot.manifest.summary,
          plugins: snapshot.manifest.plugins,
          pruned,
          warnings,
          message: `备份成功：${version}`,
        };
      });
    } catch (error) {
      const normalized = this._normalizeError(error);
      await this._log('backup', 'error', normalized.message);
      throw normalized;
    }
  }

  /**
   * List backups stored in the configured remote directory for this profile.
   * @returns {Promise<{backups: object[], remoteDir: string}>} backups, newest first.
   */
  async listBackups() {
    try {
      return await this._runExclusive(async () => {
        const cfg = await this._loadConfig();
        this._requireConfigured(cfg);
        const client = this._clientFor(cfg);
        const segments = this._segments(cfg);
        const items = (await client.list(segments)).filter((item) => !item.isCollection && this._versionRegex.test(item.name));
        const backups = [];
        for (const item of items) {
          const parsed = parseVersionName(this.profileSlug, item.name);
          if (parsed === null) continue;
          let meta = null;
          let hasMeta = false;
          let metaText = null;
          try {
            metaText = await client.getText(segments, `${item.name}.meta.json`);
          } catch (error) {
            if (error instanceof WebDavError && (error.code === 'auth' || error.code === 'timeout' || error.code === 'network')) throw error;
            if (!(error instanceof WebDavError)) throw error;
            metaText = null;
          }
          if (metaText !== null) {
            try {
              const candidate = JSON.parse(metaText);
              if (candidate !== null && typeof candidate === 'object') {
                meta = candidate;
                hasMeta = true;
              }
            } catch {
              meta = null;
              hasMeta = false;
            }
          }
          backups.push({
            version: item.name,
            createdAt: typeof meta?.createdAt === 'string' ? meta.createdAt : parsed.createdAt,
            encrypted: parsed.encrypted || meta?.encrypted === true,
            size: meta?.summary?.bytes ?? item.size,
            archiveSize: item.size,
            dshVersion: typeof meta?.dshVersion === 'string' ? meta.dshVersion : null,
            summary: meta?.summary ?? null,
            plugins: meta?.summary?.includesPlugins === true && Array.isArray(meta?.plugins) ? meta.plugins : [],
            hasMeta,
            sortKey: parsed.sortKey,
          });
        }
        backups.sort((left, right) => right.sortKey.localeCompare(left.sortKey));
        for (const item of backups) delete item.sortKey;
        return { backups, remoteDir: cfg.remoteDir, profile: this.profile };
      });
    } catch (error) {
      const normalized = this._normalizeError(error);
      await this._log('list', 'error', normalized.message);
      throw normalized;
    }
  }

  // --------------------------------------------------------------- restore

  async _buildSafetyArchive(cfg, browserPrefs) {
    const now = new Date();
    const snapshot = await this._buildSnapshot({
      includeCredentials: true,
      includePlugins: true,
      encryptionPassphrase: cfg.encryptionPassphrase,
      browserPrefs,
      createdAt: now,
    });
    await mkdir(this.preRestoreDir, { recursive: true });
    const extension = snapshot.encrypted ? '.tar.gz.enc' : '.tar.gz';
    const baseName = `pre-restore-${compactUtc(now)}`;
    let target = path.join(this.preRestoreDir, `${baseName}${extension}`);
    for (let suffix = 2; ; suffix += 1) {
      try {
        await lstat(target);
        target = path.join(this.preRestoreDir, `${baseName}-${suffix}${extension}`);
      } catch {
        break;
      }
    }
    await writeFile(target, snapshot.archive, { mode: 0o600 });
    await chmod(target, 0o600).catch(() => {});
    return target;
  }

  async _applySnapshot(manifest, payload, applyPlugins) {
    const profile = this.profile;
    const profilePrefix = `dsh-home/profiles/${profile}/`;
    const nmPrefix = `${profilePrefix}node_modules/`;
    const settingsTargets = [];
    const nodeEntries = [];
    for (const record of manifest.files) {
      if (record.path === 'browser/localStorage-keybindings.json') continue;
      const entry = payload.get(record.path);
      if (entry === undefined) throw new ServiceError('missing-file', `备份内容不完整，缺少文件：${record.path}`);
      if (record.path.startsWith(nmPrefix)) {
        if (applyPlugins) nodeEntries.push({ sub: record.path.slice(nmPrefix.length), record, entry });
        continue;
      }
      if (record.role === 'plugin' && !applyPlugins) continue;
      let target;
      if (record.path === 'userdata/keybindings.json') {
        target = this.keybindingsTarget;
      } else if (record.path.startsWith('dsh-home/')) {
        const rest = record.path.slice('dsh-home/'.length);
        target = path.resolve(this.dshHome, rest);
        if (!isInsidePath(this.dshHome, target)) throw new ServiceError('unsafe-path', `恢复目标越出了 DSH 主目录：${record.path}`);
      } else {
        throw new ServiceError('unsafe-path', `不允许恢复该路径：${record.path}`);
      }
      settingsTargets.push({ record, entry, target });
    }

    const tempRoot = path.join(this.tmpDir, `restore-${randomUUID()}`);
    const rollbackDir = path.join(tempRoot, 'rollback');
    await mkdir(rollbackDir, { recursive: true });

    const appliedSettings = [];
    let nodeModulesReplaced = false;
    let oldNodeModulesMoved = false;
    const nodeModulesTarget = path.join(this.profileDir, 'node_modules');
    let restoredSettings = 0;
    let restoredPluginControl = 0;
    let restoredNodeFiles = 0;
    let restoredSymlinks = 0;

    const rollback = async () => {
      const failures = [];
      if (nodeModulesReplaced) {
        await rm(nodeModulesTarget, { recursive: true, force: true }).catch((error) => failures.push(`移除新插件目录: ${describeFsError(error, '回滚')}`));
        if (oldNodeModulesMoved) {
          await rename(path.join(rollbackDir, 'node_modules'), nodeModulesTarget).catch((error) => failures.push(`恢复旧插件目录: ${describeFsError(error, '回滚')}`));
        }
      }
      for (const item of [...appliedSettings].reverse()) {
        try {
          if (item.backupPath !== null) {
            await mkdir(path.dirname(item.target), { recursive: true });
            await copyFile(item.backupPath, item.target);
          } else {
            await unlink(item.target).catch(() => {});
          }
        } catch (error) {
          failures.push(`恢复 ${item.record.path}: ${describeFsError(error, '回滚')}`);
        }
      }
      return failures;
    };

    try {
      let index = 0;
      for (const { record, entry, target } of settingsTargets) {
        index += 1;
        let previous = null;
        try {
          const info = await lstat(target);
          if (info.isDirectory()) throw new ServiceError('file-conflict', `恢复目标是一个目录，无法用文件覆盖：${target}`);
          previous = path.join(rollbackDir, `setting-${index}`);
          await copyFile(target, previous);
        } catch (error) {
          if (error instanceof ServiceError) throw error;
          if (!(error && typeof error === 'object' && error.code === 'ENOENT')) throw error;
          previous = null;
        }
        await mkdir(path.dirname(target), { recursive: true });
        const temporary = `${target}.webdav-${randomUUID()}.tmp`;
        const mode = record.path.endsWith('.credentials.yaml') || record.path === 'userdata/keybindings.json' ? 0o600 : (record.mode ?? 0o644);
        // Register the rollback record before touching the target: if the
        // fallback unlink+rename path fails midway, the original still returns.
        appliedSettings.push({ target, backupPath: previous, record });
        await writeFile(temporary, entry.data, { mode });
        try {
          await rename(temporary, target);
        } catch (error) {
          // Some Windows filesystems refuse to rename over an existing file.
          if (error && typeof error === 'object' && (error.code === 'EEXIST' || error.code === 'EPERM')) {
            await unlink(target).catch(() => {});
            await rename(temporary, target);
          } else {
            await unlink(temporary).catch(() => {});
            throw error;
          }
        }
        await chmod(target, mode & 0o777).catch(() => {});
        if (record.role === 'plugin') restoredPluginControl += 1;
        else restoredSettings += 1;
      }

      if (applyPlugins) {
        await mkdir(this.profileDir, { recursive: true });
        try {
          await lstat(nodeModulesTarget);
          await rename(nodeModulesTarget, path.join(rollbackDir, 'node_modules'));
          oldNodeModulesMoved = true;
        } catch (error) {
          if (!(error && typeof error === 'object' && error.code === 'ENOENT')) throw error;
          oldNodeModulesMoved = false;
        }
        // Mark the swap before creating the replacement directory so a failure
        // here still restores the previous node_modules from the rollback dir.
        nodeModulesReplaced = true;
        await mkdir(nodeModulesTarget, { recursive: true });
        const files = nodeEntries.filter((item) => item.entry.type === 'file');
        const links = nodeEntries.filter((item) => item.entry.type === 'symlink');
        for (const { sub, record, entry } of files) {
          const target = path.join(nodeModulesTarget, ...sub.split('/'));
          if (!isInsidePath(nodeModulesTarget, target)) throw new ServiceError('unsafe-path', `插件文件路径越界：${record.path}`);
          await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, entry.data, { mode: record.mode ?? 0o644 });
          await chmod(target, (record.mode ?? 0o644) & 0o777).catch(() => {});
          restoredNodeFiles += 1;
        }
        let pendingLinks = links;
        for (let pass = 0; pass < 6 && pendingLinks.length > 0; pass += 1) {
          const remaining = [];
          for (const link of pendingLinks) {
            const target = path.join(nodeModulesTarget, ...link.sub.split('/'));
            if (!isInsidePath(nodeModulesTarget, target)) throw new ServiceError('unsafe-path', `插件链接路径越界：${link.record.path}`);
            const resolvedTarget = path.resolve(path.dirname(target), link.record.linkTarget);
            if (!isInsidePath(nodeModulesTarget, resolvedTarget)) throw new ServiceError('unsafe-link', `插件链接目标越界：${link.record.path}`);
            let targetStat = null;
            try {
              targetStat = await stat(resolvedTarget);
            } catch {
              targetStat = null;
            }
            if (targetStat === null && pass < 5) {
              remaining.push(link);
              continue;
            }
            await mkdir(path.dirname(target), { recursive: true });
            let type = 'file';
            let linkTarget = link.record.linkTarget;
            if (targetStat !== null && targetStat.isDirectory()) {
              type = process.platform === 'win32' ? 'junction' : 'dir';
              if (type === 'junction') linkTarget = resolvedTarget;
            }
            if (process.platform === 'win32' && type === 'junction' && targetStat === null) {
              // Unknown target type: let Windows resolve it as a file link.
              type = 'file';
            }
            await symlink(linkTarget, target, type);
            restoredSymlinks += 1;
          }
          pendingLinks = remaining;
        }
        if (pendingLinks.length > 0) {
          throw new ServiceError('file-conflict', '部分插件符号链接的目标不存在，无法恢复插件目录。');
        }
      }

      await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
      return {
        restored: {
          settings: restoredSettings,
          pluginControlFiles: restoredPluginControl,
          pluginFiles: restoredNodeFiles,
          pluginSymlinks: restoredSymlinks,
          pluginsReplaced: nodeModulesReplaced,
        },
        nodeModulesReplaced,
      };
    } catch (error) {
      // Clean a half-written temporary file left by a failed setting write.
      const failures = await rollback();
      await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
      const detail = error instanceof ServiceError ? error.message : describeFsError(error, '写入恢复数据');
      const rollbackNote = failures.length === 0 ? '已自动回滚到恢复前状态。' : `自动回滚未完全成功：${failures.join('；')}`;
      throw new ServiceError('apply-failed', `恢复失败：${detail} ${rollbackNote}`);
    }
  }

  /**
   * Apply a previously validated backup. Requires the one-time token from
   * validateBackup plus confirm=true; always creates a local pre-restore archive.
   * @param {{token: string, confirm?: boolean, restorePlugins?: boolean, browserPrefs?: object}} request - confirmation request.
   * @returns {Promise<object>} restore result, including any browser prefs to replay.
   */
  async restoreBackup(request = {}) {
    try {
      return await this._runExclusive(async () => {
        if (request === null || typeof request !== 'object') throw new ServiceError('confirmation-required', '恢复操作需要确认。');
        if (request.confirm !== true) {
          throw new ServiceError('confirmation-required', '恢复操作尚未确认。请先校验备份、阅读摘要并点击“确认恢复”。');
        }
        if (typeof request.token !== 'string' || request.token === '') {
          throw new ServiceError('validation-required', '请先点击“校验”，通过后再确认恢复。');
        }
        const cfg = await this._loadConfig();
        this._requireConfigured(cfg);
        const stored = this._tokens.get(request.token);
        // Tokens are single-use, whether or not the apply succeeds.
        this._tokens.delete(request.token);
        if (stored === undefined || stored.expiresAt <= Date.now()) {
          throw new ServiceError('token-invalid', '恢复确认已失效，请重新校验该备份。');
        }
        if (stored.fingerprint !== this._fingerprint(cfg)) {
          throw new ServiceError('token-invalid', 'WebDAV 配置在校验后发生了变化，请重新校验该备份。');
        }

        const snapshot = await this._resolveSnapshot(stored.archive, cfg, stored.version, undefined);
        const warnings = [...snapshot.warnings];
        const manifest = snapshot.manifest;
        const archiveHasPlugins = manifest.options.includePlugins === true && manifest.summary.includesPlugins === true;
        const requestPlugins = request.restorePlugins !== false;
        const applyPlugins = requestPlugins && archiveHasPlugins;
        if (requestPlugins && !archiveHasPlugins) warnings.push('该备份未包含插件文件，本次只恢复设置和偏好。');
        else if (!requestPlugins && archiveHasPlugins) warnings.push('按你的选择，本次只恢复设置，插件列表与插件文件保持不变。');
        const prefs = normalizeBrowserPrefs(request.browserPrefs);

        let safetyArchive;
        try {
          safetyArchive = await this._buildSafetyArchive(cfg, prefs);
        } catch (error) {
          const normalized = this._normalizeError(error);
          throw new ServiceError('safety-backup-failed', `无法创建恢复前安全备份，已中止恢复：${normalized.message}`);
        }
        await this._log('safety-backup', 'ok', `已创建恢复前安全备份：${safetyArchive}`, { path: safetyArchive });

        let applied;
        try {
          applied = await this._applySnapshot(manifest, snapshot.payload, applyPlugins);
        } catch (error) {
          const normalized = this._normalizeError(error);
          throw new ServiceError('apply-failed', `${normalized.message} 恢复前安全备份位于：${safetyArchive}`);
        }

        const result = {
          version: stored.version,
          createdAt: manifest.createdAt,
          restored: applied.restored,
          settingsRestored: true,
          pluginsRestored: applyPlugins,
          clientPrefs: snapshot.clientPrefs,
          safetyArchive,
          warnings,
          reloadRequired: true,
          message: applyPlugins
            ? '设置与插件已恢复。请重新加载页面；若插件未生效，请完全退出并重新启动 DeepSeek Harness。'
            : '设置已恢复。请重新加载页面以应用新的设置与快捷键。',
        };
        await this._log(
          'restore',
          'ok',
          `恢复成功：${stored.version}（设置 ${applied.restored.settings} 个，插件文件 ${applied.restored.pluginFiles} 个${applyPlugins ? '，插件目录已替换' : '，未恢复插件'}；安全备份 ${safetyArchive}）。`,
          { version: stored.version },
        );
        return result;
      });
    } catch (error) {
      const normalized = this._normalizeError(error);
      await this._log('restore', 'error', normalized.message);
      throw normalized;
    }
  }
}
