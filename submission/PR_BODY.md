# PR 正文（awesome-dsh-plugin）

> 待仓库创建满 1 天后提交。PR 只应新增 `data/plugins/822515939__dsh-webdav-backup.yml`；不要提交本文件或修改生成后的 README。

## Add dsh-webdav-backup — versioned WebDAV backup & restore for DSH

This PR adds one plugin entry for **dsh-webdav-backup 1.0.0**:

- Repository: https://github.com/822515939/dsh-webdav-backup
- Listing file: `data/plugins/822515939__dsh-webdav-backup.yml`
- Category: `dev` (Development & Runtime)
- License: MIT
- Distribution: GitHub Release tarball at https://github.com/822515939/dsh-webdav-backup/releases/download/v1.0.0/dsh-webdav-backup-1.0.0.tgz (npm not yet published)

### What it does

`dsh-webdav-backup` adds **Settings → WebDAV backup** for backing up and restoring a DeepSeek Harness installation through the user's own WebDAV server. It creates timestamped `.tar.gz` (or AES-256-GCM-encrypted `.tar.gz.enc`) archives with `.sha256` and `.meta.json` sidecars, keeps a configurable number of versions, and verifies the checksum and every manifest entry before showing a restore confirmation. Restore requires an explicit checkbox and a one-time validation token, creates a local pre-restore safety archive first, and rolls back settings/plugin files if applying fails.

It is a snapshot-and-restore tool, not a file synchronizer: there is no scheduling, background sync, or remote browsing. Credentials and root-level JSON config are excluded by default; users must opt in, and remote WebDAV endpoints must use HTTPS. The plugin has no third-party runtime dependencies and sends data only to the WebDAV URL the user configures.

### Why `dev`

The plugin protects the development/runtime state of a DSH installation: profile cordis configuration, settings, keybindings, installed plugin files, and optionally credentials. Comparable backup/restore plugins in the catalog are filed under `dev`/`tools`; `dev` is the closest fit for an installation/configuration backup utility.

### Testing and evidence

Tested on Windows 10 Pro 10.0.22000 x64 with DSH 0.3.0-rc.3 and the DSH-bundled Node 24.22.3. Declared DSH range is `^0.3.0-rc.2`; macOS/Linux were not tested for this release.

- `node --test test/*.test.mjs` → **11 passed, 0 failed** (~2.19 s). Covers tar/gzip round-trip, AES-256-GCM and wrong passphrase, traversal/corrupt-archive rejection, config validation, backup/retention, credentials opt-in/default exclusion, plugin/link handling, validation and confirmation gate, one-time token, full/partial restore, safety archive, rollback on write failure, checksum/sidecar failures, WebDAV 507/409 injection, and loopback/cross-site host-route guards.
- `node test/live-smoke.mjs` → real DSH data, in-memory mock WebDAV only: 71.12 MiB payload, 3462 files, 12 plugins → 31.34 MiB `.tar.gz.enc`; `includesCredentials: false`, no warnings, checksum/manifest validation passed. No real profile or real WebDAV was modified.
- Built tarball installed into a fresh `--from-default-profile web` test profile. The settings nav shows **WebDAV 备份**, `/api/dsh-webdav-backup/state` reports plugin version `1.0.0` and DSH `0.3.0-rc.3`, and the defaults are `includeCredentials: false`, `includePlugins: true`. Remote plaintext `http://dav.example.com/dav` is rejected with `invalid-config`.
- Release artifact: `dsh-webdav-backup-1.0.0.tgz`, 390,438 bytes packed / 547,892 unpacked (17 files, well below 8 MiB). SHA-256 `12bec1dc20f22a439db59641aaf190d692a0f2a3002dcf6d0294ae2d89beb400` (attached to the v1.0.0 Release and included in `submission/release/`).
- Screenshots: three 1600×900 real DSH screenshots in `docs/screenshots/` and declared in `screenshots.json` (configuration; encrypted versions + logs; validation/confirmation gate). Captured in an isolated `demo` profile with a loopback mock WebDAV and demo-only credentials.

Full review dossier, machine-readable metadata, raw evidence and install/configuration notes are in the repository's `submission/` directory. The README contains complete installation, configuration, usage, backup scope, archive format, security and limitation documentation.

An additional listing was submitted through dsh.so's submit page on 2026-12-17 and is pending review (0 Critical / 1 Warning, Declared/unverified; queue issue #1074). The single warning is a static-scanner false positive on the loopback URL literal inside an explanatory error message; remote endpoints are HTTPS-only.

### Submission checklist

- [x] Public repository with MIT license and real working source: https://github.com/822515939/dsh-webdav-backup
- [x] `package.json` declares `dsh.bundle.patch` → `./cordis.patch.yml`
- [x] `dsh.client.platform = "web"` and `exports["./client"]`
- [x] Non-empty README with install/configuration/usage instructions
- [x] Tarball built, inspected and installed in a fresh profile
- [x] 1–8 screenshots declared in repository `screenshots.json`
- [x] `dsh-plugin` topic added to repository
- [ ] Repository is at least one day old at submission time
- [x] `repository` field added to `package.json` pointing at the public repo

> Maintainer note: the public repository is created in the owner's account before opening this PR. Nothing in this PR touches generated READMEs or any other plugin entry.
