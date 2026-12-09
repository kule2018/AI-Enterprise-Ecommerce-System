/**
 * 币种与舍入规则（文档 27.2）。
 *
 * 金额一律以「最小货币单位整数」存储与计算：
 * - CNY/USD/EUR 等为 2 位小数（分）；
 * - JPY/KRW 等为 0 位小数。
 * 舍入统一采用银行家舍入（round half to even），禁止各处自行处理。
 */

/** 支持的币种及其最小单位位数 */
export const CURRENCY_MINOR_UNITS: Record<string, number> = {
  CNY: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  JPY: 0,
  KRW: 0,
  HKD: 2,
  SGD: 2,
};

export const SUPPORTED_CURRENCIES = Object.keys(CURRENCY_MINOR_UNITS);

/** 取币种最小单位位数（未知币种按 2 位处理） */
export function minorUnits(currency: string): number {
  return CURRENCY_MINOR_UNITS[currency?.toUpperCase()] ?? 2;
}

/**
 * 银行家舍入（half to even）。
 * 2.5 -> 2, 3.5 -> 4, -2.5 -> -2
 */
export function roundHalfEven(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const floor = Math.floor(value);
  const diff = value - floor;
  if (Math.abs(diff - 0.5) < 1e-9) {
    return floor % 2 === 0 ? floor : floor + 1;
  }
  return value < 0 ? -roundHalfEven(-value) : Math.round(value);
}

/**
 * 按最小单位换算金额（用于最小单位位数不同的币种之间换算）。
 * from/to 为最小单位整数，rate 为汇率（1 from = rate to）。
 */
export function convertMinorUnits(
  amount: number,
  from: string,
  to: string,
  rate: number,
): number {
  const fromDigits = minorUnits(from);
  const toDigits = minorUnits(to);
  // 先把源金额放大到「元」口径，再按汇率换算，最后落到目标最小单位
  const major = amount / 10 ** fromDigits;
  const converted = major * rate;
  return roundHalfEven(converted * 10 ** toDigits);
}
