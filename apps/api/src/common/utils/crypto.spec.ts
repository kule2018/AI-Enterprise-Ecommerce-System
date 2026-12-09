import {
  generateApiKey,
  generateApiSecret,
  generateOneTimeTicket,
  hashPassword,
  sha256,
  signRequest,
  verifyPassword,
  verifySignature,
} from './crypto';

describe('加密与凭证工具（文档 26.6 安全基线）', () => {
  it('密码哈希不可逆且可验证', () => {
    const stored = hashPassword('CorrectHorse9');
    expect(stored).toMatch(/^scrypt\$/);
    expect(stored).not.toContain('CorrectHorse9');
    expect(verifyPassword('CorrectHorse9', stored)).toBe(true);
    expect(verifyPassword('wrong', stored)).toBe(false);
    expect(verifyPassword('CorrectHorse9', '')).toBe(false);
  });

  it('相同密码不同盐产生不同哈希', () => {
    const a = hashPassword('same-password');
    const b = hashPassword('same-password');
    expect(a).not.toBe(b);
  });

  it('API Key 签名正确性与防篡改', () => {
    const secret = 'test-secret';
    const signature = signRequest(secret, '1700000000', 'nonce-1', '{"a":1}');
    expect(verifySignature(secret, '1700000000', 'nonce-1', '{"a":1}', signature)).toBe(true);
    expect(verifySignature(secret, '1700000000', 'nonce-1', '{"a":2}', signature)).toBe(false);
    expect(verifySignature('other-secret', '1700000000', 'nonce-1', '{"a":1}', signature)).toBe(false);
    expect(verifySignature(secret, '1700000000', 'nonce-1', '{"a":1}', 'bad')).toBe(false);
  });

  it('凭证生成具备预期前缀与长度', () => {
    expect(generateApiKey()).toMatch(/^ak_[a-f0-9]{32}$/);
    expect(generateApiSecret()).toMatch(/^[a-f0-9]{64}$/);
    expect(generateOneTimeTicket().length).toBeGreaterThan(20);
  });

  it('sha256 输出稳定且为 64 位十六进制', () => {
    const hash = sha256('hello');
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(sha256('hello')).toBe(hash);
  });
});
