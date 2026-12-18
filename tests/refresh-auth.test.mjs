import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptToken, decryptToken, validateRefreshConfig } from '../public/refresh-auth.mjs';

const token = 'github_pat_test_only_1234567890';
const phrase = 'correct horse battery staple 42';

test('passphrase encrypts and decrypts a GitHub token', async () => {
  const config = await encryptToken(token, phrase, { iterations: 10000 });
  assert.equal(config.configured, true);
  assert.equal(config.repo, 'Yukk325/qust-radar');
  assert.equal(config.workflow, 'pages.yml');
  assert.equal(await decryptToken(config, phrase), token);
});

test('wrong passphrase and tampered ciphertext fail closed', async () => {
  const config = await encryptToken(token, phrase, { iterations: 10000 });
  await assert.rejects(decryptToken(config, phrase + 'x'), /口令错误或密文损坏/);
  const broken = { ...config, cipher: { ...config.cipher, data: config.cipher.data.slice(0, -2) + 'AA' } };
  await assert.rejects(decryptToken(broken, phrase), /口令错误或密文损坏/);
});

test('unconfigured or malformed config is rejected', async () => {
  assert.throws(() => validateRefreshConfig({ version: 1, configured: false }), /尚未配置/);
  await assert.rejects(decryptToken({ version: 1, configured: false }, phrase), /尚未配置/);
  await assert.rejects(encryptToken(token, 'short', { iterations: 10000 }), /至少需要 12 个字符/);
});
