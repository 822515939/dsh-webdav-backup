import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ArchiveError, assertSafeLinkTarget, assertSafeRelativePath, decryptArchive, encryptArchive, isEncryptedContainer,
  packTarGz, sha256Hex, unpackTarGz,
} from '../lib/archive.js';

const longDirectory = 'a-very-long-directory-name-that-forces-the-use-of-gnu-long-name-records/'.repeat(3);

test('tar.gz round-trip preserves binaries, Unicode, long paths and symlinks', async () => {
  const binary = Buffer.from(Array.from({ length: 4096 }, (_, index) => index % 256));
  const entries = [
    { path: 'manifest.json', type: 'file', data: Buffer.from('{"format":"test"}\n') },
    { path: `data/${longDirectory}deep/file.bin`, type: 'file', data: binary, mode: 0o755 },
    { path: 'data/中文目录/设置.json', type: 'file', data: Buffer.from('{"主题":"深色"}\n') },
    { path: 'data/node_modules/pkg', type: 'symlink', linkTarget: '.pnpm/pkg@1.0.0/node_modules/pkg' },
    { path: `data/node_modules/${'nested/'.repeat(30)}link`, type: 'symlink', linkTarget: `${'../'.repeat(30)}target-with-a-very-long-name`.slice(0, 180) },
  ];
  const packed = await packTarGz(entries);
  const unpacked = await unpackTarGz(packed);
  assert.equal(unpacked.size, entries.length);
  assert.equal(sha256Hex(unpacked.get(`data/${longDirectory}deep/file.bin`).data), sha256Hex(binary));
  assert.equal(unpacked.get(`data/${longDirectory}deep/file.bin`).mode, 0o755);
  assert.equal(unpacked.get('data/中文目录/设置.json').data.toString('utf8'), '{"主题":"深色"}\n');
  const link = unpacked.get('data/node_modules/pkg');
  assert.equal(link.type, 'symlink');
  assert.equal(link.linkTarget, '.pnpm/pkg@1.0.0/node_modules/pkg');
  assert.equal(unpacked.get(`data/node_modules/${'nested/'.repeat(30)}link`).type, 'symlink');
});

test('AES-256-GCM container round-trips and rejects a wrong passphrase', async () => {
  const packed = await packTarGz([{ path: 'manifest.json', type: 'file', data: Buffer.from('{}') }]);
  const encrypted = encryptArchive(packed, 'correct horse battery staple');
  assert.equal(isEncryptedContainer(encrypted), true);
  assert.deepEqual(decryptArchive(encrypted, 'correct horse battery staple'), packed);
  assert.throws(
    () => decryptArchive(encrypted, 'wrong passphrase'),
    (error) => error instanceof ArchiveError && error.code === 'bad-passphrase',
  );
  assert.throws(
    () => decryptArchive(encrypted, ''),
    (error) => error instanceof ArchiveError && error.code === 'passphrase-required',
  );
  assert.notEqual(sha256Hex(encrypted), sha256Hex(packed));
});

test('path and link validation reject traversal and absolute paths', () => {
  assert.equal(assertSafeRelativePath('dsh-home/profiles/desktop/cordis.patch.yml'), 'dsh-home/profiles/desktop/cordis.patch.yml');
  for (const bad of ['../escape', 'a/../../b', '/absolute', 'C:/windows', 'a\\b', 'a//b', './x', 'a/\0b']) {
    assert.throws(() => assertSafeRelativePath(bad), (error) => error instanceof ArchiveError && error.code === 'unsafe-path', bad);
  }
  for (const bad of ['/etc/passwd', 'C:/x', 'a\\b', '..\\outside']) {
    assert.throws(() => assertSafeLinkTarget(bad), (error) => error instanceof ArchiveError && error.code === 'unsafe-link', bad);
  }
  assert.equal(assertSafeLinkTarget('.pnpm/pkg@1.0.0/node_modules/pkg'), '.pnpm/pkg@1.0.0/node_modules/pkg');
  // Location-aware validation in the service decides whether `..` stays inside node_modules.
  assert.equal(assertSafeLinkTarget('../../sibling'), '../../sibling');
});

test('corrupted gzip and tar data are rejected', async () => {
  const packed = await packTarGz([{ path: 'manifest.json', type: 'file', data: Buffer.from('{"ok":true}') }]);
  const corrupted = Buffer.from(packed);
  corrupted[Math.floor(corrupted.length / 2)] ^= 0xff;
  await assert.rejects(() => unpackTarGz(corrupted), (error) => error instanceof ArchiveError && (error.code === 'corrupt-archive' || error.code === 'unsupported-archive'));
  await assert.rejects(() => unpackTarGz(Buffer.from('not gzip at all')), (error) => error instanceof ArchiveError && error.code === 'corrupt-archive');
});

test('packTarGz refuses entries that traverse outside the archive', async () => {
  await assert.rejects(
    () => packTarGz([{ path: 'data/../evil', type: 'file', data: Buffer.from('x') }]),
    (error) => error instanceof ArchiveError && error.code === 'unsafe-path',
  );
  await assert.rejects(
    () => packTarGz([{ path: 'data/link', type: 'symlink', linkTarget: '/etc/passwd' }]),
    (error) => error instanceof ArchiveError && error.code === 'unsafe-link',
  );
});
