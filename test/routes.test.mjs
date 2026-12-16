import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { makeRoutes } from '../lib/index.js';
import { ServiceError } from '../lib/service.js';

function startRoutes(service) {
  const routes = makeRoutes(service);
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    const route = routes.find((candidate) => candidate.path === pathname);
    if (route === undefined) {
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end('{"ok":false,"error":"not found"}');
      return;
    }
    Promise.resolve(route.handler(request, response)).catch((error) => {
      response.writeHead(500, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ ok: false, error: String(error) }));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}/api/dsh-webdav-backup` }));
  });
}

test('host routes expose state/config/logs and preserve service error codes', async (t) => {
  const calls = [];
  const service = {
    logger: { error: (message) => calls.push(['log', message]) },
    async view() { return { configured: true, url: 'https://dav.example.com/dav' }; },
    async saveConfig(draft) { calls.push(['saveConfig', draft]); return { configured: true, url: 'https://dav.example.com/dav' }; },
    async testConnection(draft) { calls.push(['testConnection', draft]); return { directoryExists: true, message: 'ok' }; },
    async listBackups() { return { backups: [{ version: 'v1' }], remoteDir: 'Backups' }; },
    async backup(options) { calls.push(['backup', options]); return { version: 'v2', warnings: [] }; },
    async validateBackup(version) {
      calls.push(['validateBackup', version]);
      if (version === 'broken') throw new ServiceError('checksum-mismatch', 'checksum mismatch');
      return { token: 't-1', version, summary: {} };
    },
    async restoreBackup(request) { calls.push(['restoreBackup', request]); return { version: request.token, clientPrefs: null }; },
    async getLogs(limit) { calls.push(['getLogs', limit]); return [{ id: '1', action: 'backup' }]; },
  };
  const { server, base } = await startRoutes(service);
  t.after(() => new Promise((resolve) => server.close(resolve)));

  let response = await fetch(`${base}/state`);
  assert.equal(response.status, 200);
  let body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.view.configured, true);

  // Wrong method is rejected by the exact route guard.
  response = await fetch(`${base}/state`, { method: 'POST', body: '{}' });
  assert.equal(response.status, 405);
  assert.equal((await response.json()).code, 'method-not-allowed');

  // Cross-site browser requests are refused even from loopback.
  response = await fetch(`${base}/state`, { headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'forbidden');

  response = await fetch(`${base}/config`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'https://dav.example.com/dav', retention: 3 }) });
  body = await response.json();
  assert.equal(body.ok, true);
  assert.deepEqual(calls.find(([name]) => name === 'saveConfig')[1], { url: 'https://dav.example.com/dav', retention: 3 });

  response = await fetch(`${base}/config`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'not json' });
  body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.code, 'invalid-request');

  response = await fetch(`${base}/test`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"password":"draft"}' });
  assert.equal((await response.json()).directoryExists, true);
  assert.deepEqual(calls.find(([name]) => name === 'testConnection')[1], { password: 'draft' });

  response = await fetch(`${base}/backups`);
  assert.deepEqual((await response.json()).backups, [{ version: 'v1' }]);

  response = await fetch(`${base}/backup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"browserPrefs":{"keybindings":{"present":false,"value":""}}}' });
  assert.equal((await response.json()).version, 'v2');
  assert.deepEqual(calls.find(([name]) => name === 'backup')[1], { browserPrefs: { keybindings: { present: false, value: '' } } });

  response = await fetch(`${base}/validate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"version":"broken"}' });
  body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.code, 'checksum-mismatch');
  assert.match(body.error, /checksum mismatch/);

  response = await fetch(`${base}/validate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  body = await response.json();
  assert.equal(body.code, 'invalid-version');

  response = await fetch(`${base}/restore`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"token":"t-1","confirm":true}' });
  body = await response.json();
  assert.equal(body.ok, true);
  assert.deepEqual(calls.find(([name]) => name === 'restoreBackup')[1], { token: 't-1', confirm: true });

  response = await fetch(`${base}/logs?limit=7`);
  body = await response.json();
  assert.equal(body.entries[0].action, 'backup');
  assert.equal(calls.filter(([name]) => name === 'getLogs').at(-1)[1], 7);

  response = await fetch(`${base}/does-not-exist`);
  assert.equal(response.status, 404);
});
