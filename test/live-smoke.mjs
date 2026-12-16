/**
 * Optional live smoke script (not part of the plugin runtime): builds a backup
 * of the real DSH home against an in-memory mock WebDAV server, validates it,
 * and never changes the local DSH profile or writes WebDAV configuration.
 * Run with: node test/live-smoke.mjs
 */
import os from 'node:os';
import path from 'node:path';
import { BackupService, defaultKeybindingsCandidates } from '../lib/service.js';
import { startMockWebDav } from './mock-webdav.mjs';

const dshHome = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
const profile = process.env.DSH_PROFILE || 'desktop';
const profileDir = process.env.DSH_PROFILE_DIR || path.join(dshHome, 'profiles', profile);
const server = await startMockWebDav();
const service = new BackupService({
  dshHome,
  profile,
  profileDir,
  dshVersion: '0.3.0-rc.3',
  keybindingsCandidates: defaultKeybindingsCandidates(),
  timeoutMs: 180_000,
});
// Configure in memory only; the real ~/.dsh/dsh-webdav-backup.json is untouched.
service._config = {
  url: server.url,
  username: server.username,
  password: server.password,
  remoteDir: 'LiveSmoke',
  retention: 1,
  includeCredentials: false,
  includePlugins: true,
  encryptionPassphrase: 'live-smoke-ephemeral',
};
try {
  const startedAt = Date.now();
  const result = await service.backup({ browserPrefs: { keybindings: { present: false, value: '' } } });
  const listing = await service.listBackups();
  const validated = await service.validateBackup(result.version);
  console.log(JSON.stringify({
    version: result.version,
    archiveMiB: Number((listing.backups[0]?.archiveSize / 1024 / 1024).toFixed(2)),
    payloadMiB: Number((result.summary.bytes / 1024 / 1024).toFixed(2)),
    files: result.summary.regularFiles,
    symlinks: result.summary.symlinks,
    includesCredentials: result.summary.includesCredentials,
    includesPlugins: result.summary.includesPlugins,
    plugins: result.plugins.length,
    warnings: [...result.warnings, ...validated.warnings],
    elapsedMs: Date.now() - startedAt,
    validated: Boolean(validated.token),
  }, null, 2));
} finally {
  await server.close();
}
