/**
 * dsh-webdav-backup — Host half.
 *
 * Exposes loopback-only JSON routes used by the Web settings panel. All real
 * work lives in BackupService so the UI, tests and any future caller share one
 * implementation.
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { BackupService, PLUGIN_VERSION, ServiceError } from './service.js';
import { defaultKeybindingsCandidates } from './service.js';

export const name = 'dsh-webdav-backup';
export const inject = ['webServer'];

const API_BASE = '/api/dsh-webdav-backup';
const MAX_JSON_BODY_BYTES = 1024 * 1024;

function detectDshVersion() {
  const installDir = process.env.DSH_INSTALL_DIR;
  if (typeof installDir === 'string' && installDir !== '') {
    try {
      const manifest = JSON.parse(readFileSync(path.join(installDir, 'package.json'), 'utf8'));
      if (manifest && typeof manifest.version === 'string') return manifest.version;
    } catch {
      /* fall through to the compat default */
    }
  }
  return '0.0.0';
}

function detectProfile(dshHome) {
  if (typeof process.env.DSH_PROFILE === 'string' && process.env.DSH_PROFILE !== '') return process.env.DSH_PROFILE;
  if (existsSync(path.join(dshHome, 'profiles', 'desktop'))) return 'desktop';
  return 'web';
}

/** Strict loopback fence: only this machine may read or rewrite backup config or data. */
function isLoopbackRequest(request) {
  const address = request.socket.remoteAddress;
  if (address !== '127.0.0.1' && address !== '::1' && address !== '::ffff:127.0.0.1') return false;
  const host = request.headers.host;
  if (typeof host !== 'string') return false;
  let hostUrl;
  try {
    hostUrl = new URL(`http://${host}`);
  } catch {
    return false;
  }
  if (hostUrl.hostname !== '127.0.0.1' && hostUrl.hostname !== 'localhost' && hostUrl.hostname !== '[::1]') return false;
  if (request.headers['sec-fetch-site'] === 'cross-site') return false;
  const origin = request.headers.origin;
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === hostUrl.host;
  } catch {
    return false;
  }
}

function writeJson(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
  });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_JSON_BODY_BYTES) return { ok: false, error: '请求体过大。' };
    chunks.push(buffer);
  }
  if (chunks.length === 0) return { ok: true, value: {} };
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: '请求体必须是 JSON 对象。' };
    return { ok: true, value: parsed };
  } catch {
    return { ok: false, error: '请求体不是有效的 JSON。' };
  }
}

function errorPayload(error) {
  if (error instanceof ServiceError) return { ok: false, code: error.code, error: error.message };
  return { ok: false, code: 'internal', error: error instanceof Error ? error.message : String(error) };
}

/**
 * Build the route table for one service instance.
 * @param {BackupService} service - backup service.
 * @returns {object[]} WebServer exact routes.
 */
export function makeRoutes(service) {
  const guard = (request, response, method) => {
    if (!isLoopbackRequest(request)) {
      writeJson(response, 403, { ok: false, code: 'forbidden', error: '仅允许本机访问该接口。' });
      return false;
    }
    if (request.method !== method) {
      writeJson(response, 405, { ok: false, code: 'method-not-allowed', error: `不支持的请求方法：${request.method}` });
      return false;
    }
    return true;
  };

  const withJson = (method, handler) => ({
    kind: 'exact',
    path: `${API_BASE}/${handler.route}`,
    handler: async (request, response) => {
      if (!guard(request, response, method)) return;
      try {
        const result = await handler.run(request);
        writeJson(response, 200, { ok: true, ...result });
      } catch (error) {
        const payload = errorPayload(error);
        if (payload.code === 'internal') {
          try {
            service.logger?.error?.(`dsh-webdav-backup: ${payload.error}`);
          } catch {
            /* logging must not break the response */
          }
        }
        writeJson(response, 200, payload);
      }
    },
  });

  const stateRoute = withJson('GET', {
    route: 'state',
    run: async () => ({ view: await service.view(), pluginVersion: PLUGIN_VERSION }),
  });

  const configRoute = withJson('POST', {
    route: 'config',
    run: async (request) => {
      const body = await readJsonBody(request);
      if (!body.ok) throw new ServiceError('invalid-request', body.error);
      const view = await service.saveConfig(body.value);
      return { view };
    },
  });

  const testRoute = withJson('POST', {
    route: 'test',
    run: async (request) => {
      const body = await readJsonBody(request);
      if (!body.ok) throw new ServiceError('invalid-request', body.error);
      return await service.testConnection(body.value);
    },
  });

  const backupsRoute = withJson('GET', {
    route: 'backups',
    run: async () => await service.listBackups(),
  });

  const backupRoute = withJson('POST', {
    route: 'backup',
    run: async (request) => {
      const body = await readJsonBody(request);
      if (!body.ok) throw new ServiceError('invalid-request', body.error);
      return await service.backup({ browserPrefs: body.value.browserPrefs });
    },
  });

  const validateRoute = withJson('POST', {
    route: 'validate',
    run: async (request) => {
      const body = await readJsonBody(request);
      if (!body.ok) throw new ServiceError('invalid-request', body.error);
      if (typeof body.value.version !== 'string') throw new ServiceError('invalid-version', '缺少要校验的备份版本。');
      return await service.validateBackup(body.value.version);
    },
  });

  const restoreRoute = withJson('POST', {
    route: 'restore',
    run: async (request) => {
      const body = await readJsonBody(request);
      if (!body.ok) throw new ServiceError('invalid-request', body.error);
      return await service.restoreBackup(body.value);
    },
  });

  const logsRoute = withJson('GET', {
    route: 'logs',
    run: async (request) => {
      let limit = 100;
      try {
        const parsed = Number.parseInt(new URL(request.url, 'http://localhost').searchParams.get('limit') ?? '', 10);
        if (Number.isInteger(parsed) && parsed > 0) limit = parsed;
      } catch {
        /* default limit */
      }
      return { entries: await service.getLogs(limit) };
    },
  });

  return [stateRoute, configRoute, testRoute, backupsRoute, backupRoute, validateRoute, restoreRoute, logsRoute];
}

/**
 * Mount the WebDAV backup service.
 * @param {object} ctx - Cordis host context carrying webServer.
 * @param {{enabled?: boolean}} [config] - plugin row config.
 */
export function apply(ctx, config) {
  if (config?.enabled === false) return;
  const dshHome = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME !== ''
    ? process.env.DSH_HOME
    : path.join(homedir(), '.dsh');
  const profile = detectProfile(dshHome);
  const profileDir = typeof process.env.DSH_PROFILE_DIR === 'string' && process.env.DSH_PROFILE_DIR !== ''
    ? process.env.DSH_PROFILE_DIR
    : path.join(dshHome, 'profiles', profile);
  const service = new BackupService({
    dshHome,
    profile,
    profileDir,
    dshVersion: detectDshVersion(),
    keybindingsCandidates: defaultKeybindingsCandidates(),
  });
  service.logger = ctx.logger;
  const routes = makeRoutes(service);
  ctx.effect(() => {
    const disposers = routes.map((route) => ctx.webServer.register(route));
    return () => {
      for (const dispose of disposers) dispose();
    };
  }, 'dsh-webdav-backup: routes');
}
