# dsh-webdav-backup 1.0.0

First public release of the DeepSeek Harness plugin for backing up and restoring settings, keybindings and installed plugins through a user-configured WebDAV server.

## Highlights

- **Settings → WebDAV backup** panel with connection test, configurable remote directory and retention (1–100 versions).
- Versioned `.tar.gz` archives with `.sha256` and `.meta.json` sidecars; optional AES-256-GCM encryption with a scrypt-derived key.
- Safe defaults: credentials and root-level JSON config are excluded unless explicitly enabled; remote WebDAV endpoints must use HTTPS (loopback HTTP is allowed for local testing).
- **Validate & restore…**: verifies the remote checksum, decrypts when needed, checks every manifest entry and path/link constraint, then shows a summary that requires explicit checkbox confirmation and a one-time validation token.
- Local pre-restore safety archive and automatic rollback on write failure; restores can be settings-only or include installed plugin files.
- No third-party runtime dependencies; code is readable ESM/JS and uses only Node.js built-ins, global `fetch` and standard WebDAV methods.

## Compatibility

- Declared DSH range: `^0.3.0-rc.2`
- Verified: DSH `0.3.0-rc.3`, Windows 10 Pro `10.0.22000` x64, DSH-bundled Node `24.22.3`.
- macOS and Linux were not tested for this release.
- WebDAV Basic authentication and `PROPFIND`, `MKCOL`, `PUT`, `GET`, `DELETE` support are required.

## Install

```sh
dsh plugin --profile desktop add https://github.com/822515939/dsh-webdav-backup/releases/download/v1.0.0/dsh-webdav-backup-1.0.0.tgz
```

Or, after cloning the repository:

```sh
dsh plugin --profile desktop add ./submission/release/dsh-webdav-backup-1.0.0.tgz
```

Open **Settings → WebDAV backup** after installing and refreshing the page. See the [README](../README.md) for configuration, backup scope, restore flow, security notes and limitations.

## Verification

- `node --test test/*.test.mjs`: 11 passed, 0 failed.
- `node test/live-smoke.mjs`: 3462 files / 12 plugins / 71.12 MiB payload → 31.34 MiB encrypted archive, validated, no warnings, credentials excluded.
- Final tarball installed into a fresh DSH profile; settings entry and default safety settings verified.
- Review dossier: [MARKET_SUBMISSION.md](MARKET_SUBMISSION.md); evidence: [evidence/README.md](evidence/README.md).

## Checksums

See [SHA256SUMS](release/SHA256SUMS) or the attached `SHA256SUMS` asset.

## License

MIT © 2026 dsh-webdav-backup contributors.
