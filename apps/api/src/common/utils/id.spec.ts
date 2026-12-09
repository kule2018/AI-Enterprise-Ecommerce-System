import { generateBizNo, generateId, uuid } from './id';

describe('ID 与单据号生成', () => {
  it('generateId 支持前缀且单调递增（时间前缀）', () => {
    const a = generateId('sku');
    const b = generateId('sku');
    expect(a).toMatch(/^sku_[0-9a-z]{9}[0-9a-f]{16}$/);
    expect(a.slice(0, 13) <= b.slice(0, 13)).toBe(true);
    expect(a).not.toBe(b);
  });

  it('uuid 符合标准格式', () => {
    expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('单据号带业务前缀与日期', () => {
    const no = generateBizNo('ORD');
    expect(no).toMatch(/^ORD\d{8}[0-9A-F]{8}$/);
    expect(generateBizNo('STL')).toMatch(/^STL\d{8}[0-9A-F]{8}$/);
  });
});
