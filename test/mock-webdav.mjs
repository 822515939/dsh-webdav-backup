/**
 * Minimal in-memory WebDAV server for integration tests. Implements the exact
 * subset the plugin uses: Basic auth, PROPFIND, MKCOL, GET, PUT and DELETE.
 */
import http from 'node:http';
import path from 'node:path';

function escapeXml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function dirnameOf(pathname) {
  if (pathname === '/') return '/';
  const parent = path.posix.dirname(pathname);
  return parent === '' ? '/' : parent;
}

function encodeHref(pathname, isDir) {
  const encoded = pathname.split('/').map((part) => encodeURIComponent(part)).join('/');
  return isDir && !encoded.endsWith('/') ? `${encoded}/` : encoded;
}

/**
 * Start a mock WebDAV server on a random loopback port.
 * @param {{username?: string, password?: string, basePath?: string, port?: number}} [options] - credentials, base collection and optional fixed port.
 * @returns {Promise<object>} server handle.
 */
export async function startMockWebDav(options = {}) {
  const username = options.username ?? 'tester';
  const password = options.password ?? 'secret';
  const basePath = options.basePath ?? '/dav';
  const port = options.port ?? 0;
  const data = new Map([['/', { type: 'dir' }], [basePath, { type: 'dir' }]]);
  const requests = [];
  const state = { intercept: null };
  const expectedAuth = `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400).end('bad path');
      return;
    }
    const canonical = pathname.replace(/\/+$/u, '') || '/';
    const failStatus = state.intercept === null ? null : state.intercept(req.method, canonical);
    const send = (status, body, headers = {}) => {
      requests.push({ method: req.method, path: canonical, status });
      res.writeHead(status, headers);
      res.end(body);
    };
    if (failStatus !== null && failStatus !== undefined) {
      send(failStatus, `<error>injected ${failStatus}</error>`, { 'content-type': 'text/plain; charset=utf-8' });
      return;
    }
    if (req.headers.authorization !== expectedAuth) {
      send(401, 'Unauthorized', { 'www-authenticate': 'Basic realm="dsh-test"' });
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);

    if (req.method === 'PROPFIND') {
      const node = data.get(canonical);
      if (node === undefined) {
        send(404, 'not found');
        return;
      }
      const depth = String(req.headers.depth ?? '1');
      const entries = [{ pathname: canonical, node }];
      if (depth !== '0' && node.type === 'dir') {
        for (const [candidate, value] of data.entries()) {
          if (candidate !== canonical && dirnameOf(candidate) === canonical) entries.push({ pathname: candidate, node: value });
        }
      }
      const responses = entries.map(({ pathname: entryPath, node: entry }) => {
        const isDir = entry.type === 'dir';
        const href = encodeHref(entryPath, isDir);
        const props = isDir
          ? '<d:resourcetype><d:collection/></d:resourcetype>'
          : `<d:resourcetype/><d:getcontentlength>${entry.body.length}</d:getcontentlength>`;
        return `<d:response><d:href>${escapeXml(href)}</d:href><d:propstat><d:prop>${props}<d:getlastmodified>${new Date().toUTCString()}</d:getlastmodified><d:displayname>${escapeXml(path.posix.basename(entryPath))}</d:displayname></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
      }).join('');
      send(207, `<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">${responses}</d:multistatus>`, {
        'content-type': 'application/xml; charset=utf-8',
      });
      return;
    }

    if (req.method === 'MKCOL') {
      if (data.has(canonical)) {
        send(405, 'already exists');
        return;
      }
      const parent = dirnameOf(canonical);
      if (!data.has(parent) || data.get(parent).type !== 'dir') {
        send(409, 'parent collection missing');
        return;
      }
      data.set(canonical, { type: 'dir' });
      send(201, 'created');
      return;
    }

    if (req.method === 'PUT') {
      const parent = dirnameOf(canonical);
      if (!data.has(parent) || data.get(parent).type !== 'dir') {
        send(409, 'parent collection missing');
        return;
      }
      if (data.get(canonical)?.type === 'dir') {
        send(405, 'cannot overwrite collection');
        return;
      }
      data.set(canonical, { type: 'file', body: Buffer.from(body) });
      send(201, 'created');
      return;
    }

    if (req.method === 'GET') {
      const node = data.get(canonical);
      if (node === undefined || node.type !== 'file') {
        send(404, 'not found');
        return;
      }
      send(200, node.body, { 'content-type': 'application/octet-stream' });
      return;
    }

    if (req.method === 'DELETE') {
      const node = data.get(canonical);
      if (node === undefined) {
        send(404, 'not found');
        return;
      }
      if (node.type === 'dir') {
        for (const key of [...data.keys()]) {
          if (key === canonical || key.startsWith(`${canonical}/`)) data.delete(key);
        }
      } else {
        data.delete(canonical);
      }
      send(204, '');
      return;
    }

    send(405, 'method not allowed');
  });

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const listeningPort = server.address().port;
  return {
    url: `http://127.0.0.1:${listeningPort}${basePath}/`,
    port: listeningPort,
    username,
    password,
    basePath,
    data,
    requests,
    state,
    setIntercept(fn) {
      state.intercept = fn;
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
