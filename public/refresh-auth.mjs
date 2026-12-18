// Encrypts a GitHub token with a passphrase in the browser. The ciphertext is safe to publish;
// the passphrase is the only secret and is never sent to a server.
export const DEFAULT_ITERATIONS = 600000;

export function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(passphrase, salt, iterations, usages) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export async function encryptToken(token, passphrase, options = {}) {
  if (typeof token !== 'string' || !token.trim()) throw new Error('缺少 GitHub Token');
  if (typeof passphrase !== 'string' || passphrase.length < 12) throw new Error('刷新口令至少需要 12 个字符');
  const iterations = Number(options.iterations || DEFAULT_ITERATIONS);
  if (!Number.isInteger(iterations) || iterations < 10000) throw new Error('PBKDF2 迭代次数无效');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations, ['encrypt']);
  const data = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(token)
  ));
  return {
    version: 1,
    configured: true,
    repo: options.repo || 'Yukk325/qust-radar',
    workflow: options.workflow || 'pages.yml',
    ref: options.ref || 'main',
    kdf: {
      algo: 'PBKDF2',
      hash: 'SHA-256',
      iterations,
      salt: bytesToBase64(salt)
    },
    cipher: {
      algo: 'AES-GCM',
      iv: bytesToBase64(iv),
      data: bytesToBase64(data)
    }
  };
}

export function validateRefreshConfig(config) {
  if (!config || config.version !== 1 || config.configured !== true) throw new Error('云端刷新尚未配置');
  if (typeof config.repo !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(config.repo)) throw new Error('刷新配置里的仓库格式无效');
  if (typeof config.workflow !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(config.workflow)) throw new Error('刷新配置里的工作流格式无效');
  if (typeof config.ref !== 'string' || !config.ref) throw new Error('刷新配置里的分支无效');
  if (!config.kdf || config.kdf.algo !== 'PBKDF2' || config.kdf.hash !== 'SHA-256') throw new Error('刷新配置里的加密参数无效');
  if (!config.cipher || config.cipher.algo !== 'AES-GCM') throw new Error('刷新配置里的加密参数无效');
  return config;
}

export async function decryptToken(config, passphrase) {
  validateRefreshConfig(config);
  if (typeof passphrase !== 'string' || !passphrase) throw new Error('请输入刷新口令');
  const iterations = Number(config.kdf.iterations);
  if (!Number.isInteger(iterations) || iterations < 10000) throw new Error('刷新配置里的加密参数无效');
  try {
    const salt = base64ToBytes(config.kdf.salt);
    const iv = base64ToBytes(config.cipher.iv);
    const data = base64ToBytes(config.cipher.data);
    const key = await deriveKey(passphrase, salt, iterations, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('口令错误或密文损坏');
  }
}
