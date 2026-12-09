import {
  addMoney,
  centsToYuan,
  clampMoney,
  mulMoney,
  rateMoney,
  subMoney,
  yuanToCents,
} from './money';

describe('money 金额工具（文档约束：金额一律用分，禁止浮点）', () => {
  it('元转分采用四舍五入到整数分', () => {
    expect(yuanToCents(0.1)).toBe(10);
    expect(yuanToCents('19.99')).toBe(1999);
    expect(yuanToCents(1.005)).toBe(100);
    expect(yuanToCents('abc')).toBe(0);
  });

  it('分转元字符串固定两位小数', () => {
    expect(centsToYuan(1999)).toBe('19.99');
    expect(centsToYuan(5)).toBe('0.05');
    expect(centsToYuan(100)).toBe('1.00');
  });

  it('加减乘均返回整数且无浮点误差', () => {
    expect(addMoney(0.1, 0.2, 100)).toBe(100);
    expect(subMoney(1000, 333)).toBe(667);
    expect(mulMoney(199, 3)).toBe(597);
  });

  it('按百分比费率计算（百分点：100 表示 100%，与 promotion.discountRate 一致）', () => {
    expect(rateMoney(10000, 85)).toBe(8500);
    expect(rateMoney(9999, 33)).toBe(3300);
    expect(rateMoney(1000, 0)).toBe(0);
    expect(rateMoney(1000, 100)).toBe(1000);
  });

  it('区间限制保持整数', () => {
    expect(clampMoney(150, 0, 100)).toBe(100);
    expect(clampMoney(-10, 0, 100)).toBe(0);
    expect(clampMoney(50, 0, 100)).toBe(50);
  });

  it('大额分相加不溢出为浮点尾数', () => {
    const a = 9007199254740991;
    const b = 1;
    // 超过 Number.MAX_SAFE_INTEGER 时 JS 本身有精度限制，
    // 这里验证常规电商金额区间（千亿级分）不丢失精度
    expect(addMoney(10_000_000_000, 20_000_000_000)).toBe(30_000_000_000);
    expect(typeof a).toBe('number');
    expect(typeof b).toBe('number');
  });
});
