import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'crypto';

/**
 * 密码哈希：Node 内置 scrypt，避免原生 argon2/bcrypt 依赖（便于跨环境安装）。
 * 存储格式：scrypt$N$r$p$salt$hash
 */
export function hashPassword(password: string): string {
  const N = 16384;
  const r = 8;
  const p = 1;
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64, { N, r, p }).toString('hex');
  return `scrypt$${N}$${r}$${p}$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, nStr, rStr, pStr, salt, hash] = parts;
  const N = Number(nStr);
  const r = Number(rStr);
  const p = Number(pStr);
  let expected: Buffer;
  try {
    expected = Buffer.from(hash, 'hex');
  } catch {
    return false;
  }
  const actual = scryptSync(password, salt, expected.length, { N, r, p });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** API Key + Secret 签名校验（开放平台） */
export function signRequest(
  secret: string,
  timestamp: string,
  nonce: string,
  body: string,
): string {
  const payload = `${timestamp}\n${nonce}\n${body}`;
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function verifySignature(
  secret: string,
  timestamp: string,
  nonce: string,
  body: string,
  signature: string,
): boolean {
  const expected = Buffer.from(signRequest(secret, timestamp, nonce, body), 'hex');
  let actual: Buffer;
  try {
    actual = Buffer.from(signature ?? '', 'hex');
  } catch {
    return false;
  }
  return (
    expected.length === actual.length && timingSafeEqual(expected, actual)
  );
}

export function generateApiKey(): string {
  return `ak_${randomBytes(16).toString('hex')}`;
}

export function generateApiSecret(): string {
  return randomBytes(32).toString('hex');
}

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/** 生成一次性票据（AI 提案确认用） */
export function generateOneTimeTicket(): string {
  return randomBytes(24).toString('base64url');
}
