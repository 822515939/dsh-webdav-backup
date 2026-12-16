import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm, stat, symlink, unlink, writeFile, lstat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BackupService } from '../lib/service.js';
import { WebDavClient } from '../lib/webdav.js';
import { unpackTarGz } from '../lib/archive.js';
import { startMockWebDav } from './mock-webdav.mjs';

const ORIGINAL_CORDIS = [
  '- id: agent-default-model',
  '  name: "@deepseek-ai/dsh-agent-default-model"',
  '  config:',
  '    provider: deepseek-official',
  '    model: deepseek-flash',
  '    reasoningEffort: max',
  '- id: ui-theme',
  '  name: "@deepseek-ai/dsh-client-ui-theme"',
  '  config:',
  '    preference: dark',
  '    fontSize: 15',
  '',
].join('\n');
const CHANGED_CORDIS = ORIGINAL_CORDIS.replace('deepseek-flash', 'changed-model').replace('preference: dark', 'preference: light');
const ORIGINAL_CREDENTIALS = 'deepseek:\n  apiKey: sk-original-test-key\n';
const ORIGINAL_KEYBINDINGS = JSON.stringify({ schemaVersion: 2, profiles: { 'desktop:windows': { 'session.new': { code: 'KeyN', modifiers: ['primary'] } } } }, null, 2);
const BROWSER_PREFS = { keybindings: { present: true, value: JSON.stringify({ schemaVersion: 2, profiles: { 'web:windows': {} } }) } };
const CURRENT_BROWSER_PREFS = { keybindings: { present: true, value: JSON.stringify({ schemaVersion: 2, profiles: { 'web:windows': {} } }) } };

async function makeFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-webdav-backup-test-'));
  const dshHome = path.join(root, '.dsh');
  const profileDir = path.join(dshHome, 'profiles', 'desktop');
  const nodeModules = path.join(profileDir, 'node_modules');
  const keybindings = path.join(root, 'userData', 'keybindings.json');
  await mkdir(path.join(nodeModules, 'plugin-a', 'lib'), { recursive: true });
  await mkdir(path.join(nodeModules, '@scope', 'plugin-b'), { recursive: true });
  await mkdir(path.join(nodeModules, '@local'), { recursive: true });
  await writeFile(path.join(profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-desktop',
    private: true,
    dependencies: { 'plugin-a': '1.0.0', '@scope/plugin-b': '2.0.0', 'linked-plugin': 'link:../linked' },
    dsh: { profile: { bundles: ['plugin-a', '@scope/plugin-b', 'linked-plugin'] } },
  }, null, 2));
  await writeFile(path.join(profileDir, 'cordis.patch.yml'), ORIGINAL_CORDIS);
  await writeFile(path.join(profileDir, 'cordis.yml'), '[]\n');
  await writeFile(path.join(profileDir, 'pnpm-workspace.yaml'), 'packages: []\n');
  await writeFile(path.join(profileDir, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n");
  await writeFile(path.join(nodeModules, 'plugin-a', 'package.json'), '{"name":"plugin-a","version":"1.0.0","main":"index.js"}\n');
  await writeFile(path.join(nodeModules, 'plugin-a', 'index.js'), 'export const hello = "plugin-a";\n');
  await writeFile(path.join(nodeModules, 'plugin-a', 'lib', 'util.js'), 'export const util = 42;\n');
  await writeFile(path.join(nodeModules, '@scope', 'plugin-b', 'package.json'), '{"name":"@scope/plugin-b","version":"2.0.0"}\n');
  await writeFile(path.join(nodeModules, '@scope', 'plugin-b', 'index.js'), 'export const b = true;\n');
  // An internal link (the shape pnpm uses for top-level packages) must be
  // preserved as a relative symlink rather than duplicated or dereferenced.
  await symlink(
    process.platform === 'win32' ? path.join(nodeModules, 'plugin-a') : 'plugin-a',
    path.join(nodeModules, 'linked-internal'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );

  // A linked plugin outside node_modules must be dereferenced so the backup is portable.
  const externalLinked = path.join(root, 'external-linked-plugin');
  await mkdir(path.join(externalLinked, 'dist'), { recursive: true });
  await writeFile(path.join(externalLinked, 'package.json'), '{"name":"linked-plugin","version":"3.0.0"}\n');
  await writeFile(path.join(externalLinked, 'dist', 'index.js'), 'export const linked = true;\n');
  await symlink(externalLinked, path.join(nodeModules, 'linked-plugin'), process.platform === 'win32' ? 'junction' : 'dir');

  // Another external link for a scoped plugin (comparable to @local/... links).
  const externalScoped = path.join(root, 'local-thinking-viz');
  await mkdir(externalScoped, { recursive: true });
  await writeFile(path.join(externalScoped, 'package.json'), '{"name":"@local/thinking-viz","version":"0.1.0"}\n');
  await writeFile(path.join(externalScoped, 'index.js'), 'export default 1;\n');
  await symlink(externalScoped, path.join(nodeModules, '@local', 'thinking-viz'), process.platform === 'win32' ? 'junction' : 'dir');

  await writeFile(path.join(dshHome, '.credentials.yaml'), ORIGINAL_CREDENTIALS);
  await writeFile(path.join(dshHome, 'dsh-mt-mcp.json'), '{"url":"http://192.168.1.23:8787/mcp","token":"phone-token"}\n');
  await writeFile(path.join(dshHome, 'settings.yaml'), 'general:\n  language: zh-CN\n');
  await writeFile(path.join(dshHome, '.dshw-usage.json'), '{"usage":1}\n');
  await writeFile(path.join(dshHome, 'dsh-help-me-to-ask.log'), 'log line\n');
  await mkdir(path.dirname(keybindings), { recursive: true });
  await writeFile(keybindings, ORIGINAL_KEYBINDINGS);

  // This plugin's own WebDAV config (written later by saveConfig) and log
  // directory must never be archived.
  await mkdir(path.join(dshHome, 'webdav-backup', 'logs'), { recursive: true });
  await writeFile(path.join(dshHome, 'webdav-backup', 'logs', 'operations.log'), '{"message":"old log"}\n');

  return { root, dshHome, profileDir, nodeModules, keybindings, externalLinked, externalScoped };
}

function makeService(fixture) {
  return new BackupService({
    dshHome: fixture.dshHome,
    profile: 'desktop',
    profileDir: fixture.profileDir,
    dshVersion: '0.3.0-rc.3',
    keybindingsCandidates: [fixture.keybindings],
    timeoutMs: 5000,
  });
}

async function configure(service, server, extra = {}) {
  return service.saveConfig({
    url: server.url,
    username: server.username,
    password: server.password,
    remoteDir: 'Backups/Test',
    retention: 2,
    includeCredentials: true,
    includePlugins: true,
    ...extra,
  });
}

test('configuration is validated, secrets never leak into the view, and connection failures are classified', async (t) => {
  const fixture = await makeFixture();
  const server = await startMockWebDav();
  t.after(async () => {
    await server.close();
    await rm(fixture.root, { recursive: true, force: true });
  });
  const service = makeService(fixture);

  let view = await service.view();
  assert.equal(view.configured, false);
  assert.equal(view.includeCredentials, false, 'credentials must be opt-in for a new configuration');
  assert.equal(view.includePlugins, true);
  await assert.rejects(() => service.backup({}), (error) => error.code === 'not-configured');

  await assert.rejects(() => service.saveConfig({ url: 'ftp://example.com/dav' }), /http:\/\/ 或 https:\/\//);
  await assert.rejects(
    () => service.saveConfig({ url: 'http://dav.example.com/dav' }),
    (error) => error.code === 'invalid-config' && /必须使用 https:\/\//.test(error.message),
    'plaintext HTTP must be refused for non-loopback WebDAV hosts',
  );
  await assert.rejects(() => service.saveConfig({ url: 'https://u:p@example.com/dav' }), /不要把账号密码写在地址里/);
  await assert.rejects(() => configure(service, server, { retention: 0 }), /保留份数必须是 1 到 100/);
  await assert.rejects(() => configure(service, server, { remoteDir: '../escape' }), /远程目录/);

  view = await configure(service, server);
  assert.equal(view.configured, true);
  assert.equal(view.url, server.url.replace(/\/+$/u, ''));
  assert.equal(view.remoteDir, 'Backups/Test');
  assert.equal(view.hasPassword, true);
  assert.equal(view.hasEncryptionPassphrase, false);
  assert.equal(JSON.stringify(view).includes('secret'), false, 'the password must never appear in the view');
  assert.equal(JSON.stringify(view).includes(server.password), false);
  const saved = JSON.parse(await readFile(path.join(fixture.dshHome, 'dsh-webdav-backup.json'), 'utf8'));
  assert.equal(saved.password, 'secret');

  // Wrong draft credentials report an auth error and do not change saved settings.
  await assert.rejects(() => service.testConnection({ password: 'wrong' }), (error) => error.code === 'auth' && /权限不足或账号密码错误/.test(error.message));
  const probe = await service.testConnection({});
  assert.equal(probe.directoryExists, false, 'test must not create the remote directory');
  assert.match(probe.message, /连接成功/);

  // Network failure is reported as a network error rather than a generic failure.
  await assert.rejects(
    () => service.testConnection({ url: 'http://127.0.0.1:1/dav/' }),
    (error) => error.code === 'network' && /网络连接失败/.test(error.message),
  );

  view = await service.saveConfig({ password: '' });
  assert.equal(view.hasPassword, true, 'a blank password draft keeps the saved one');
  view = await service.saveConfig({ clearPassword: true, password: undefined });
  assert.equal(view.hasPassword, false);
  // No password and no username means anonymous Basic auth; the mock rejects it with an auth error.
  await assert.rejects(() => service.testConnection({}), (error) => error.code === 'auth');
});

test('end-to-end backup, retention, validation, restore, safety backup and encryption', async (t) => {
  const fixture = await makeFixture();
  const server = await startMockWebDav();
  t.after(async () => {
    await server.close();
    await rm(fixture.root, { recursive: true, force: true });
  });
  const service = makeService(fixture);
  await configure(service, server);

  // --- three backups, retaining only the latest two -----------------------
  const first = await service.backup({ browserPrefs: BROWSER_PREFS });
  const second = await service.backup({ browserPrefs: BROWSER_PREFS });
  const third = await service.backup({ browserPrefs: BROWSER_PREFS });
  assert.match(first.warnings.join('\n'), /未启用加密/, 'unencrypted backups containing credentials warn about plaintext storage');
  assert.match(first.version, /^dsh-desktop-\d{8}-\d{6}(?:-\d+)?\.tar\.gz$/);
  assert.equal(new Set([first.version, second.version, third.version]).size, 3, 'versions must be unique');
  let listing = await service.listBackups();
  assert.equal(listing.backups.length, 2, 'retention must keep only the latest two versions');
  assert.deepEqual(listing.backups.map((item) => item.version), [third.version, second.version]);
  assert.equal(listing.backups[0].encrypted, false);
  assert.equal(listing.backups[0].summary.includesCredentials, true);
  assert.equal(listing.backups[0].summary.includesPlugins, true);
  assert.equal(await server.data.has(`/dav/Backups/Test/${first.version}`), false, 'pruned archive must be deleted');
  assert.equal(await server.data.has(`/dav/Backups/Test/${first.version}.sha256`), false);
  assert.equal(await server.data.has(`/dav/Backups/Test/${first.version}.meta.json`), false);

  // --- archive contents and secrets exclusion ------------------------------
  const client = new WebDavClient({ url: server.url, username: server.username, password: server.password });
  const archiveEntries = await unpackTarGz(await client.get(['Backups', 'Test'], third.version));
  const manifest = JSON.parse(archiveEntries.get('manifest.json').data.toString('utf8'));
  assert.equal(manifest.format, 'dsh-webdav-backup');
  assert.equal(manifest.manifestVersion, 1);
  assert.equal(manifest.profile, 'desktop');
  assert.equal(manifest.dshVersion, '0.3.0-rc.3');
  const paths = manifest.files.map((file) => file.path);
  for (const expected of [
    'dsh-home/profiles/desktop/package.json',
    'dsh-home/profiles/desktop/cordis.patch.yml',
    'dsh-home/profiles/desktop/pnpm-lock.yaml',
    'dsh-home/.credentials.yaml',
    'dsh-home/dsh-mt-mcp.json',
    'dsh-home/settings.yaml',
    'dsh-home/profiles/desktop/node_modules/plugin-a/lib/util.js',
    'dsh-home/profiles/desktop/node_modules/@scope/plugin-b/package.json',
    'dsh-home/profiles/desktop/node_modules/linked-plugin/dist/index.js',
    'dsh-home/profiles/desktop/node_modules/@local/thinking-viz/index.js',
    'userdata/keybindings.json',
    'browser/localStorage-keybindings.json',
  ]) {
    assert.ok(paths.includes(expected), `archive should include ${expected}`);
  }
  for (const forbidden of [
    'dsh-home/dsh-webdav-backup.json',
    'dsh-home/webdav-backup/logs/operations.log',
    'dsh-home/.dshw-usage.json',
    'dsh-home/dsh-help-me-to-ask.log',
  ]) {
    assert.equal(paths.includes(forbidden), false, `archive must never include ${forbidden}`);
  }
  assert.ok(paths.every((item) => !item.includes('dsh-webdav-backup.json')));
  const extEntry = archiveEntries.get('data/dsh-home/profiles/desktop/node_modules/linked-plugin/package.json');
  assert.equal(extEntry.type, 'file', 'external linked plugins are dereferenced into regular files');
  const internalEntry = archiveEntries.get('data/dsh-home/profiles/desktop/node_modules/linked-internal');
  assert.equal(internalEntry.type, 'symlink', 'internal links are stored as symlinks');
  assert.equal(internalEntry.linkTarget, 'plugin-a');
  assert.deepEqual(manifest.plugins, ['@scope/plugin-b', 'linked-plugin', 'plugin-a']);
  assert.equal(archiveEntries.get('data/browser/localStorage-keybindings.json').data.toString('utf8').includes('web:windows'), true);

  // --- validation and confirmation gate ------------------------------------
  const validated = await service.validateBackup(third.version);
  assert.match(validated.token, /^[0-9a-f-]{36}$/);
  assert.equal(validated.summary.regularFiles > 0, true);
  assert.equal(validated.summary.symlinks, 1);
  assert.equal(validated.summary.includesCredentials, true);
  assert.equal(validated.summary.includesBrowserPrefs, true);
  assert.equal(validated.summary.includesKeybindings, true);
  assert.equal(validated.options.encrypted, false);
  assert.deepEqual(validated.warnings, []);

  await assert.rejects(
    () => service.restoreBackup({ token: validated.token, confirm: false }),
    (error) => error.code === 'confirmation-required',
  );
  await assert.rejects(
    () => service.restoreBackup({ confirm: true, token: '' }),
    (error) => error.code === 'validation-required',
  );

  // --- mutate local state, then restore ------------------------------------
  await writeFile(path.join(fixture.profileDir, 'cordis.patch.yml'), CHANGED_CORDIS);
  await writeFile(path.join(fixture.dshHome, '.credentials.yaml'), 'deepseek:\n  apiKey: sk-changed-key\n');
  await unlink(path.join(fixture.dshHome, 'dsh-mt-mcp.json'));
  await writeFile(path.join(fixture.nodeModules, 'plugin-a', 'lib', 'util.js'), 'export const util = 0;\n');
  await mkdir(path.join(fixture.nodeModules, 'extra-plugin'), { recursive: true });
  await writeFile(path.join(fixture.nodeModules, 'extra-plugin', 'package.json'), '{"name":"extra-plugin"}\n');
  await writeFile(fixture.keybindings, '{"schemaVersion":2,"profiles":{}}');

  const restored = await service.restoreBackup({
    token: validated.token, confirm: true, restorePlugins: true, browserPrefs: CURRENT_BROWSER_PREFS,
  });
  assert.equal(restored.pluginsRestored, true);
  assert.equal(restored.restored.pluginsReplaced, true);
  assert.equal(restored.restored.settings > 0, true);
  assert.equal(restored.restored.pluginFiles > 0, true);
  assert.deepEqual(restored.clientPrefs, BROWSER_PREFS);
  assert.equal(await readFile(path.join(fixture.profileDir, 'cordis.patch.yml'), 'utf8'), ORIGINAL_CORDIS);
  assert.equal(await readFile(path.join(fixture.dshHome, '.credentials.yaml'), 'utf8'), ORIGINAL_CREDENTIALS);
  assert.equal(await readFile(path.join(fixture.dshHome, 'dsh-mt-mcp.json'), 'utf8'), '{"url":"http://192.168.1.23:8787/mcp","token":"phone-token"}\n');
  assert.equal(await readFile(path.join(fixture.nodeModules, 'plugin-a', 'lib', 'util.js'), 'utf8'), 'export const util = 42;\n');
  assert.equal(await readFile(fixture.keybindings, 'utf8'), ORIGINAL_KEYBINDINGS);
  await assert.rejects(() => lstat(path.join(fixture.nodeModules, 'extra-plugin')), { code: 'ENOENT' });
  const linkedStat = await lstat(path.join(fixture.nodeModules, 'linked-plugin'));
  assert.equal(linkedStat.isDirectory(), true);
  assert.equal(linkedStat.isSymbolicLink(), false, 'restored external link becomes a real directory');
  assert.equal(await readFile(path.join(fixture.nodeModules, 'linked-plugin', 'dist', 'index.js'), 'utf8'), 'export const linked = true;\n');
  assert.equal(await readFile(path.join(fixture.nodeModules, '@scope', 'plugin-b', 'index.js'), 'utf8'), 'export const b = true;\n');
  assert.equal(await readFile(path.join(fixture.nodeModules, '@local', 'thinking-viz', 'package.json'), 'utf8'), '{"name":"@local/thinking-viz","version":"0.1.0"}\n');
  const internalLink = await lstat(path.join(fixture.nodeModules, 'linked-internal'));
  assert.equal(internalLink.isSymbolicLink(), true, 'internal node_modules links stay symlinks');
  assert.equal(await readFile(path.join(fixture.nodeModules, 'linked-internal', 'lib', 'util.js'), 'utf8'), 'export const util = 42;\n');

  // Safety archive captures the state that existed immediately before the restore.
  const safetyStat = await stat(restored.safetyArchive);
  assert.equal(safetyStat.isFile(), true);
  const safetyEntries = await unpackTarGz(await readFile(restored.safetyArchive));
  const safetyManifest = JSON.parse(safetyEntries.get('manifest.json').data.toString('utf8'));
  assert.equal(safetyManifest.summary.includesPlugins, true);
  assert.equal(safetyEntries.get('data/dsh-home/profiles/desktop/cordis.patch.yml').data.toString('utf8'), CHANGED_CORDIS);
  assert.equal(safetyEntries.get('data/dsh-home/.credentials.yaml').data.toString('utf8'), 'deepseek:\n  apiKey: sk-changed-key\n');
  assert.ok(safetyEntries.get('data/dsh-home/profiles/desktop/node_modules/extra-plugin/package.json'));

  // One-time token cannot be replayed.
  await assert.rejects(
    () => service.restoreBackup({ token: validated.token, confirm: true, browserPrefs: CURRENT_BROWSER_PREFS }),
    (error) => error.code === 'token-invalid',
  );

  // --- restore settings only ------------------------------------------------
  const settingsOnly = await service.validateBackup(third.version);
  await writeFile(path.join(fixture.profileDir, 'cordis.patch.yml'), CHANGED_CORDIS);
  await writeFile(path.join(fixture.nodeModules, 'plugin-a', 'marker.txt'), 'keep-me');
  const settingsResult = await service.restoreBackup({
    token: settingsOnly.token, confirm: true, restorePlugins: false, browserPrefs: CURRENT_BROWSER_PREFS,
  });
  assert.equal(settingsResult.pluginsRestored, false);
  assert.equal(settingsResult.restored.pluginsReplaced, false);
  assert.equal(await readFile(path.join(fixture.profileDir, 'cordis.patch.yml'), 'utf8'), ORIGINAL_CORDIS);
  assert.equal(await readFile(path.join(fixture.nodeModules, 'plugin-a', 'marker.txt'), 'utf8'), 'keep-me');
  assert.match(settingsResult.warnings.join('\n'), /只恢复设置/);

  // --- encryption ------------------------------------------------------------
  await configure(service, server, { encryptionPassphrase: 'vault-passphrase' });
  const encryptedBackup = await service.backup({ browserPrefs: BROWSER_PREFS });
  assert.match(encryptedBackup.version, /\.tar\.gz\.enc$/);
  assert.equal(encryptedBackup.encrypted, true);
  assert.equal(encryptedBackup.warnings.join('\n').includes('未启用加密'), false);
  const encryptedBytes = await client.get(['Backups', 'Test'], encryptedBackup.version);
  assert.equal(encryptedBytes.subarray(0, 8).toString('ascii'), 'DSHBAK1\0');
  listing = await service.listBackups();
  assert.equal(listing.backups[0].version, encryptedBackup.version);
  assert.equal(listing.backups[0].encrypted, true);
  const encryptedValidated = await service.validateBackup(encryptedBackup.version);
  assert.equal(encryptedValidated.options.encrypted, true);
  assert.equal(encryptedValidated.summary.includesCredentials, true);

  // Missing / wrong passphrases produce distinct, clear errors.
  await service.saveConfig({ clearEncryptionPassphrase: true });
  await assert.rejects(() => service.validateBackup(encryptedBackup.version), (error) => error.code === 'passphrase-required');
  await service.saveConfig({ encryptionPassphrase: 'wrong-passphrase' });
  await assert.rejects(() => service.validateBackup(encryptedBackup.version), (error) => error.code === 'bad-passphrase');
  await service.saveConfig({ encryptionPassphrase: 'vault-passphrase' });
  const validatedAgain = await service.validateBackup(encryptedBackup.version);
  const encryptedRestore = await service.restoreBackup({
    token: validatedAgain.token, confirm: true, restorePlugins: false, browserPrefs: CURRENT_BROWSER_PREFS,
  });
  assert.equal(encryptedRestore.pluginsRestored, false);

  // --- logs ------------------------------------------------------------------
  const logs = await service.getLogs(200);
  assert.ok(logs.some((entry) => entry.action === 'backup' && entry.status === 'ok'));
  assert.ok(logs.some((entry) => entry.action === 'validate' && entry.status === 'ok'));
  assert.ok(logs.some((entry) => entry.action === 'restore' && entry.status === 'ok'));
  assert.ok(logs.some((entry) => entry.action === 'prune' && entry.status === 'ok'));
  assert.ok(logs.some((entry) => entry.action === 'validate' && entry.status === 'error'));
  const allLogsText = JSON.stringify(logs);
  for (const secret of ['vault-passphrase', 'wrong-passphrase', server.password]) {
    assert.equal(allLogsText.includes(secret), false, `logs must not contain secret ${secret}`);
  }
  const logFileText = await readFile(path.join(fixture.dshHome, 'webdav-backup', 'logs', 'operations.log'), 'utf8');
  assert.match(logFileText, /"action":"backup"/);
});

test('corrupted archives and WebDAV write failures are reported with actionable errors', async (t) => {
  const fixture = await makeFixture();
  const server = await startMockWebDav();
  t.after(async () => {
    await server.close();
    await rm(fixture.root, { recursive: true, force: true });
  });
  const service = makeService(fixture);
  await configure(service, server);
  const backup = await service.backup({ browserPrefs: BROWSER_PREFS });

  // Write failures preserve clear classifications and do not leave partial versions.
  server.setIntercept((method) => (method === 'PUT' ? 507 : null));
  await assert.rejects(() => service.backup({ browserPrefs: BROWSER_PREFS }), (error) => /存储空间不足|HTTP 507/.test(error.message));
  server.setIntercept((method) => (method === 'PUT' ? 409 : null));
  await assert.rejects(() => service.backup({ browserPrefs: BROWSER_PREFS }), (error) => /文件冲突|HTTP 409/.test(error.message));
  server.setIntercept(null);
  let listing = await service.listBackups();
  assert.equal(listing.backups.length, 1, 'failed uploads must not create extra versions');
  assert.equal(listing.backups[0].version, backup.version);

  // Tampering with the remote archive is caught before any restore is offered.
  const client = new WebDavClient({ url: server.url, username: server.username, password: server.password });
  const original = await client.get(['Backups', 'Test'], backup.version);
  const tampered = Buffer.from(original);
  tampered[tampered.length - 10] ^= 0x01;
  await client.put(['Backups', 'Test'], backup.version, tampered);
  await assert.rejects(() => service.validateBackup(backup.version), (error) => error.code === 'checksum-mismatch' && /SHA-256/.test(error.message));

  // A valid archive without its .sha256 sidecar still passes manifest-level validation, with a warning.
  await client.put(['Backups', 'Test'], backup.version, original);
  await client.delete(['Backups', 'Test'], `${backup.version}.sha256`);
  const validated = await service.validateBackup(backup.version);
  assert.ok(validated.warnings.some((warning) => warning.includes('.sha256')));
  assert.ok(validated.token);
  await client.put(['Backups', 'Test'], `${backup.version}.meta.json`, Buffer.from('not-json-at-all'));
  const stillValid = await service.validateBackup(backup.version);
  assert.ok(stillValid.token, 'corrupt sidecar metadata must not block archive validation');

  // A missing remote version is reported as not found.
  await assert.rejects(
    () => service.validateBackup(`dsh-desktop-20000101-000000.tar.gz`),
    (error) => error.code === 'not-found',
  );
  await assert.rejects(() => service.validateBackup('../evil.tar.gz'), (error) => error.code === 'invalid-version');

  // Remote directory listing reports an empty state when the directory was never created.
  await service.saveConfig({ remoteDir: 'NotCreatedYet' });
  const empty = await service.listBackups();
  assert.deepEqual(empty.backups, []);
});

test('a failed apply rolls back both settings and the plugin directory', async (t) => {
  const fixture = await makeFixture();
  t.after(() => rm(fixture.root, { recursive: true, force: true }));
  const service = makeService(fixture);

  // Simulate an archive whose plugin entry conflicts with its own child path:
  // writing node_modules/plugin-a as a file makes the next mkdir fail after the
  // settings file and node_modules have already been replaced.
  const manifest = {
    files: [
      { path: 'dsh-home/profiles/desktop/cordis.patch.yml', role: 'setting', type: 'file' },
      { path: 'dsh-home/profiles/desktop/node_modules/plugin-a', role: 'plugin', type: 'file' },
      { path: 'dsh-home/profiles/desktop/node_modules/plugin-a/lib/util.js', role: 'plugin', type: 'file' },
    ],
  };
  const payload = new Map([
    ['dsh-home/profiles/desktop/cordis.patch.yml', { type: 'file', data: Buffer.from('restored-but-rolled-back\n') }],
    ['dsh-home/profiles/desktop/node_modules/plugin-a', { type: 'file', data: Buffer.from('not a directory') }],
    ['dsh-home/profiles/desktop/node_modules/plugin-a/lib/util.js', { type: 'file', data: Buffer.from('x') }],
  ]);

  await assert.rejects(
    () => service._applySnapshot(manifest, payload, true),
    (error) => error.code === 'apply-failed' && /已自动回滚到恢复前状态/.test(error.message),
  );
  assert.equal(await readFile(path.join(fixture.profileDir, 'cordis.patch.yml'), 'utf8'), ORIGINAL_CORDIS);
  assert.equal(await readFile(path.join(fixture.nodeModules, 'plugin-a', 'lib', 'util.js'), 'utf8'), 'export const util = 42;\n');
  assert.equal(await readFile(path.join(fixture.nodeModules, 'plugin-a', 'index.js'), 'utf8'), 'export const hello = "plugin-a";\n');
  const internalLink = await lstat(path.join(fixture.nodeModules, 'linked-internal'));
  assert.equal(internalLink.isSymbolicLink(), true, 'the original node_modules links are restored by rollback');
});

test('disabling plugin files also omits the plugin list and lockfiles from the archive', async (t) => {
  const fixture = await makeFixture();
  const server = await startMockWebDav();
  t.after(async () => {
    await server.close();
    await rm(fixture.root, { recursive: true, force: true });
  });
  const service = makeService(fixture);
  await configure(service, server, { includePlugins: false });
  const result = await service.backup({ browserPrefs: BROWSER_PREFS });
  assert.equal(result.summary.includesPlugins, false);
  assert.deepEqual(result.plugins, []);
  const client = new WebDavClient({ url: server.url, username: server.username, password: server.password });
  const entries = await unpackTarGz(await client.get(['Backups', 'Test'], result.version));
  const manifest = JSON.parse(entries.get('manifest.json').data.toString('utf8'));
  const paths = manifest.files.map((file) => file.path);
  assert.ok(paths.includes('dsh-home/profiles/desktop/cordis.patch.yml'));
  assert.ok(paths.includes('dsh-home/profiles/desktop/cordis.yml'));
  assert.ok(paths.includes('dsh-home/.credentials.yaml'));
  for (const forbidden of [
    'dsh-home/profiles/desktop/package.json',
    'dsh-home/profiles/desktop/pnpm-lock.yaml',
    'dsh-home/profiles/desktop/pnpm-workspace.yaml',
    'dsh-home/profiles/desktop/node_modules/plugin-a/package.json',
  ]) {
    assert.equal(paths.includes(forbidden), false, `plugin-list backup must omit ${forbidden}`);
  }
  assert.deepEqual(manifest.plugins, []);
  const validated = await service.validateBackup(result.version);
  assert.equal(validated.summary.includesPlugins, false);
  assert.deepEqual(validated.plugins, []);
  const listing = await service.listBackups();
  assert.deepEqual(listing.backups[0].plugins, []);

  // Turning off credentials additionally drops .credentials.yaml and root
  // JSON configs that may carry bearer tokens, while keeping YAML settings.
  await configure(service, server, { includePlugins: false, includeCredentials: false });
  const privateBackup = await service.backup({ browserPrefs: BROWSER_PREFS });
  assert.equal(privateBackup.summary.includesCredentials, false);
  const privateEntries = await unpackTarGz(await client.get(['Backups', 'Test'], privateBackup.version));
  const privatePaths = JSON.parse(privateEntries.get('manifest.json').data.toString('utf8')).files.map((file) => file.path);
  assert.ok(privatePaths.includes('dsh-home/profiles/desktop/cordis.patch.yml'));
  assert.ok(privatePaths.includes('dsh-home/settings.yaml'));
  for (const forbidden of [
    'dsh-home/.credentials.yaml',
    'dsh-home/dsh-mt-mcp.json',
  ]) {
    assert.equal(privatePaths.includes(forbidden), false, `credential-free backup must omit ${forbidden}`);
  }
  const privateValidated = await service.validateBackup(privateBackup.version);
  assert.equal(privateValidated.summary.includesCredentials, false);
  assert.equal(privateValidated.summary.includesPlugins, false);
});
