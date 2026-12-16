/**
 * Minimal WebDAV client built on the runtime's global fetch. Supports Basic
 * authentication, collection creation (MKCOL), PROPFIND, GET, PUT and DELETE.
 * Errors are classified so the UI can explain network, credential, permission
 * and conflict failures instead of surfacing bare HTTP status codes.
 */
// Uploads and downloads of a plugin-rich profile can be tens of megabytes, so
// the per-request timeout leaves room for slow links instead of aborting at 30s.
const DEFAULT_TIMEOUT_MS = 120_000;
const USER_AGENT = 'dsh-webdav-backup/1.0';

const PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?>'
  + '<d:propfind xmlns:d="DAV:"><d:prop>'
  + '<d:resourcetype/><d:getcontentlength/><d:getlastmodified/><d:displayname/>'
  + '</d:prop></d:propfind>';

/** Classified WebDAV error. */
export class WebDavError extends Error {
  /**
   * @param {string} code - stable error code.
   * @param {string} message - human readable explanation.
   * @param {{status?: number, method?: string, detail?: string}} [info] - HTTP context.
   */
  constructor(code, message, info = {}) {
    super(message);
    this.name = 'WebDavError';
    this.code = code;
    this.status = info.status;
    this.method = info.method;
    this.detail = info.detail;
  }
}

function cleanDetail(text) {
  return String(text ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

/**
 * Validate and normalize the configured WebDAV base URL.
 * @param {unknown} raw - user supplied URL.
 * @returns {string} normalized URL without a trailing slash.
 */
export function normalizeBaseUrl(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new WebDavError('invalid-config', '请填写 WebDAV 地址（以 http:// 或 https:// 开头）。');
  }
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new WebDavError('invalid-config', 'WebDAV 地址不是合法的 URL。示例：https://dav.example.com/dav/');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new WebDavError('invalid-config', 'WebDAV 地址必须以 http:// 或 https:// 开头。');
  }
  if (parsed.protocol === 'http:' && !['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname)) {
    throw new WebDavError('invalid-config', '为避免账号密码和备份内容以明文传输，远程 WebDAV 地址必须使用 https://（仅本机回环地址 http://localhost、http://127.0.0.1 或 http://[::1] 例外）。');
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new WebDavError('invalid-config', '请不要把账号密码写在地址里，分别填写到「账号」和「密码」输入框。');
  }
  if (parsed.search !== '' || parsed.hash !== '') {
    throw new WebDavError('invalid-config', 'WebDAV 地址不能包含查询参数（?…）或锚点（#…）。');
  }
  const pathname = parsed.pathname.replace(/\/+$/u, '');
  return `${parsed.origin}${pathname}`;
}

/**
 * Normalize a remote directory relative to the WebDAV base URL.
 * @param {unknown} raw - directory such as `DeepSeekBackups` or `dsh/backups`.
 * @returns {string} normalized directory without leading/trailing slashes ('' means the base URL itself).
 */
export function normalizeRemoteDir(raw) {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') throw new WebDavError('invalid-config', '远程目录格式不正确。');
  const trimmed = raw.trim().replace(/\\/gu, '/').replace(/^\/+|\/+$/gu, '');
  if (trimmed === '') return '';
  if (trimmed.length > 300) throw new WebDavError('invalid-config', '远程目录过长（最多 300 个字符）。');
  for (const segment of trimmed.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new WebDavError('invalid-config', '远程目录不能包含空片段、"." 或 ".."。');
    }
    if (/[\u0000-\u001f\u007f]/u.test(segment)) {
      throw new WebDavError('invalid-config', '远程目录不能包含控制字符。');
    }
  }
  return trimmed;
}

/**
 * Build an encoded WebDAV URL from the base URL and path segments.
 * @param {string} baseUrl - normalized base URL.
 * @param {string[]} segments - path segments below the base URL.
 * @param {boolean} [collection] - append a trailing slash for a collection.
 * @returns {string} encoded URL.
 */
export function joinUrl(baseUrl, segments, collection = false) {
  let url = baseUrl.replace(/\/+$/u, '');
  for (const segment of segments) url += `/${encodeURIComponent(segment)}`;
  if (collection) url += '/';
  return url;
}

function decodeXmlEntities(text) {
  return text
    .replace(/&#x([0-9a-fA-F]+);/gu, (_match, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/gu, (_match, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&amp;/gu, '&');
}

function hrefToName(href, baseUrl) {
  let pathname = href;
  try {
    pathname = new URL(href, `${baseUrl}/`).pathname;
  } catch {
    /* already a path */
  }
  const parts = pathname.split('/').filter((part) => part !== '');
  const last = parts.length > 0 ? parts[parts.length - 1] : '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/**
 * Parse a WebDAV multistatus XML document.
 * @param {string} xml - response body.
 * @param {string} [baseUrl] - base used to resolve relative hrefs.
 * @returns {Array<{href: string, name: string, isCollection: boolean, size: number, lastModified: string}>} parsed resources.
 */
export function parseMultistatus(xml, baseUrl = 'http://localhost') {
  const items = [];
  const responsePattern = /<(?:[A-Za-z0-9_-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?response>/gu;
  let match;
  while ((match = responsePattern.exec(xml)) !== null) {
    const block = match[1];
    const hrefMatch = /<(?:[A-Za-z0-9_-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?href>/u.exec(block);
    if (hrefMatch === null) continue;
    const href = decodeXmlEntities(hrefMatch[1].trim());
    const sizeMatch = /<(?:[A-Za-z0-9_-]+:)?getcontentlength\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?getcontentlength>/u.exec(block);
    const modifiedMatch = /<(?:[A-Za-z0-9_-]+:)?getlastmodified\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?getlastmodified>/u.exec(block);
    const isCollection = /<(?:[A-Za-z0-9_-]+:)?collection(?:\s*\/\s*)?>/u.test(block);
    items.push({
      href,
      name: hrefToName(href, baseUrl),
      isCollection,
      size: sizeMatch === null ? 0 : Number.parseInt(sizeMatch[1].trim(), 10) || 0,
      lastModified: modifiedMatch === null ? '' : modifiedMatch[1].trim(),
    });
  }
  return items;
}

function classifyStatus(status) {
  if (status === 401 || status === 403) return 'auth';
  if (status === 404) return 'not-found';
  if (status === 409 || status === 412 || status === 423) return 'conflict';
  if (status === 405 || status === 501) return 'unsupported';
  if (status === 507) return 'storage-full';
  if (status >= 500) return 'server-error';
  return 'protocol';
}

function messageForStatus(code, status, method, detail, timeoutMs) {
  const suffix = detail === '' ? '' : ` 服务器返回：${detail}`;
  switch (code) {
    case 'auth':
      return `权限不足或账号密码错误（HTTP ${status}，${method}）。请检查 WebDAV 账号、密码，以及该账号对目标目录的读写权限。${suffix}`;
    case 'not-found':
      return `远程文件或目录不存在（HTTP 404，${method}）。${suffix}`;
    case 'conflict':
      return `WebDAV 文件冲突或目录状态异常（HTTP ${status}，${method}）。目标目录可能不存在、被占用或被锁定。${suffix}`;
    case 'storage-full':
      return `WebDAV 服务器存储空间不足（HTTP 507，${method}）。请清理空间或更换目录后重试。${suffix}`;
    case 'unsupported':
      return `WebDAV 服务器不支持该操作（HTTP ${status}，${method}）。请确认地址指向支持 WebDAV 的目录（而非普通网页地址）。${suffix}`;
    case 'server-error':
      return `WebDAV 服务器内部错误（HTTP ${status}，${method}）。请稍后重试或查看服务器日志。${suffix}`;
    default:
      return `WebDAV 请求失败（HTTP ${status}，${method}）。${suffix}`;
  }
}

/** Classified WebDAV client. */
export class WebDavClient {
  /**
   * @param {{url: string, username?: string, password?: string, timeoutMs?: number, fetchImpl?: typeof fetch}} options - connection settings.
   */
  constructor(options) {
    this.baseUrl = normalizeBaseUrl(options.url);
    this.username = typeof options.username === 'string' ? options.username : '';
    this.password = typeof options.password === 'string' ? options.password : '';
    this.timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this.fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch;
    if (typeof this.fetchImpl !== 'function') throw new WebDavError('network', '当前运行环境没有可用的 fetch，无法连接 WebDAV。');
  }

  _authHeader() {
    if (this.username === '' && this.password === '') return null;
    return `Basic ${Buffer.from(`${this.username}:${this.password}`, 'utf8').toString('base64')}`;
  }

  async _send(method, url, { body, headers = {}, depth, okStatuses }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const requestHeaders = { 'User-Agent': USER_AGENT, ...headers };
    const auth = this._authHeader();
    if (auth !== null) requestHeaders.Authorization = auth;
    if (depth !== undefined) requestHeaders.Depth = String(depth);
    let response;
    let buffer;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers: requestHeaders,
        body,
        signal: controller.signal,
        redirect: 'follow',
      });
      buffer = Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (controller.signal.aborted) {
        throw new WebDavError('timeout', `请求超时（${Math.round(this.timeoutMs / 1000)} 秒，${method}）。请检查网络连接，或稍后重试。`);
      }
      const causeCode = error && typeof error === 'object' ? (error.cause?.code ?? error.code ?? '') : '';
      const raw = error instanceof Error ? error.message : String(error);
      const detail = causeCode !== '' ? `${causeCode}: ${raw}` : raw;
      throw new WebDavError('network', `网络连接失败（${method}）：${cleanDetail(detail) || '无法连接到服务器'}。请检查 WebDAV 地址、网络、代理或 HTTPS 证书。`);
    } finally {
      clearTimeout(timer);
    }
    if (!okStatuses.has(response.status)) {
      const detail = cleanDetail(buffer.toString('utf8'));
      const code = classifyStatus(response.status);
      throw new WebDavError(code, messageForStatus(code, response.status, method, detail, this.timeoutMs), {
        status: response.status,
        method,
        detail,
      });
    }
    return { status: response.status, headers: response.headers, buffer };
  }

  /** Full URL of the base collection. */
  get rootUrl() {
    return `${this.baseUrl}/`;
  }

  /**
   * Verify that the server answers WebDAV requests and report whether the remote directory exists.
   * @param {string[]} segments - directory segments below the base URL.
   * @returns {Promise<{directory: string, directoryExists: boolean}>} probe result.
   */
  async test(segments) {
    await this._propfind(this.rootUrl, 0);
    let directoryExists = true;
    if (segments.length > 0) {
      try {
        await this._propfind(joinUrl(this.baseUrl, segments, true), 0);
      } catch (error) {
        if (error instanceof WebDavError && error.code === 'not-found') directoryExists = false;
        else throw error;
      }
    }
    return { directory: segments.join('/'), directoryExists };
  }

  async _propfind(url, depth) {
    const result = await this._send('PROPFIND', url, {
      headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      body: PROPFIND_BODY,
      depth,
      okStatuses: new Set([200, 207]),
    });
    return parseMultistatus(result.buffer.toString('utf8'), this.baseUrl);
  }

  /**
   * Create the remote directory path if it does not exist yet (including parents).
   * @param {string[]} segments - directory segments below the base URL.
   * @returns {Promise<void>} resolves when the final collection exists.
   */
  async ensureDirectory(segments) {
    for (let index = 1; index <= segments.length; index += 1) {
      const url = joinUrl(this.baseUrl, segments.slice(0, index), true);
      const result = await this._send('MKCOL', url, {
        okStatuses: new Set([200, 201, 204, 301, 302, 405]),
      });
      void result;
    }
    // Confirm the final collection exists and is readable. A server may answer
    // 405 for an existing non-collection resource, which this probe detects.
    await this._propfind(segments.length > 0 ? joinUrl(this.baseUrl, segments, true) : this.rootUrl, 0);
  }

  /**
   * List resources directly inside a collection.
   * @param {string[]} segments - collection segments.
   * @returns {Promise<Array<{href: string, name: string, isCollection: boolean, size: number, lastModified: string}>>} entries (missing collection yields []).
   */
  async list(segments) {
    const url = joinUrl(this.baseUrl, segments, true);
    try {
      return await this._propfind(url, 1);
    } catch (error) {
      if (error instanceof WebDavError && error.code === 'not-found') return [];
      throw error;
    }
  }

  /**
   * Upload a file with PUT.
   * @param {string[]} segments - collection segments.
   * @param {string} name - file name inside the collection.
   * @param {Buffer|Uint8Array|string} body - file content.
   * @returns {Promise<void>} resolves on success.
   */
  async put(segments, name, body) {
    await this._send('PUT', joinUrl(this.baseUrl, [...segments, name], false), {
      body,
      headers: { 'Content-Type': 'application/octet-stream' },
      okStatuses: new Set([200, 201, 204]),
    });
  }

  /**
   * Download a file.
   * @param {string[]} segments - collection segments.
   * @param {string} name - file name inside the collection.
   * @returns {Promise<Buffer>} file bytes.
   */
  async get(segments, name) {
    const result = await this._send('GET', joinUrl(this.baseUrl, [...segments, name], false), {
      okStatuses: new Set([200]),
    });
    return result.buffer;
  }

  /**
   * Download a small text file (sidecar metadata/checksum).
   * @param {string[]} segments - collection segments.
   * @param {string} name - file name inside the collection.
   * @returns {Promise<string>} UTF-8 text.
   */
  async getText(segments, name) {
    return (await this.get(segments, name)).toString('utf8');
  }

  /**
   * Delete a file. A missing file is treated as already deleted.
   * @param {string[]} segments - collection segments.
   * @param {string} name - file name inside the collection.
   * @returns {Promise<void>} resolves on deletion or 404.
   */
  async delete(segments, name) {
    await this._send('DELETE', joinUrl(this.baseUrl, [...segments, name], false), {
      okStatuses: new Set([200, 202, 204, 404]),
    });
  }
}
