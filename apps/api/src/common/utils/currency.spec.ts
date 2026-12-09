import {
  CURRENCY_MINOR_UNITS,
  convertMinorUnits,
  minorUnits,
  roundHalfEven,
} from './currency';

describe('多币种与舍入（文档 27.2）', () => {
  it('各币种最小单位位数正确', () => {
    expect(CURRENCY_MINOR_UNITS.CNY).toBe(2);
    expect(CURRENCY_MINOR_UNITS.JPY).toBe(0);
    expect(minorUnits('usd')).toBe(2);
    expect(minorUnits('JPY')).toBe(0);
    expect(minorUnits('UNKNOWN')).toBe(2);
  });

  it('银行家舍入：2.5->2、3.5->4、-2.5->-2', () => {
    expect(roundHalfEven(2.5)).toBe(2);
    expect(roundHalfEven(3.5)).toBe(4);
    expect(roundHalfEven(-2.5)).toBe(-2);
    expect(roundHalfEven(1.4)).toBe(1);
    expect(roundHalfEven(1.6)).toBe(2);
    expect(roundHalfEven(NaN)).toBe(0);
  });

  it('同最小单位币种换算按汇率计算', () => {
    // 1 CNY = 0.14 USD，10000 分 = 100 元 -> 14 美元 = 1400 美分
    expect(convertMinorUnits(10000, 'CNY', 'USD', 0.14)).toBe(1400);
  });

  it('跨最小单位币种换算：CNY(2位) -> JPY(0位)', () => {
    // 10000 分 = 100 元，汇率 20 -> 2000 日元（0 位小数）
    expect(convertMinorUnits(10000, 'CNY', 'JPY', 20)).toBe(2000);
  });

  it('相同币种换算不改变金额', () => {
    expect(convertMinorUnits(1234, 'CNY', 'CNY', 1)).toBe(1234);
  });
});
