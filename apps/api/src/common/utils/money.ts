/**
 * 金额工具：金额一律以「分」为单位的整数存储与计算，禁止浮点。
 * 落地约束 #3：金额使用 Decimal/分，禁止浮点运算。
 */

export type Money = number;

/** 元 -> 分（四舍五入到分） */
export function yuanToCents(yuan: number | string): Money {
  const n = typeof yuan === 'string' ? Number(yuan) : yuan;
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

/** 分 -> 元字符串（两位小数） */
export function centsToYuan(cents: Money): string {
  return (Math.round(cents) / 100).toFixed(2);
}

/** 分 -> 元数值，仅用于展示，勿用于存储 */
export function centsToYuanNumber(cents: Money): number {
  return Math.round(cents) / 100;
}

/** 安全加法（分） */
export function addMoney(...values: Money[]): Money {
  return values.reduce((acc, v) => acc + Math.round(v ?? 0), 0);
}

/** 安全减法（分） */
export function subMoney(a: Money, b: Money): Money {
  return Math.round(a ?? 0) - Math.round(b ?? 0);
}

/** 安全乘法：分 * 数量 */
export function mulMoney(a: Money, qty: number): Money {
  return Math.round(a ?? 0) * Math.round(qty ?? 0);
}

/** 按百分比计算金额（分），rate 为百分点整数：100 表示 100%，85 表示 85%（与 promotion.discountRate 一致） */
export function rateMoney(amount: Money, ratePercent: number): Money {
  return Math.round((amount * ratePercent) / 100);
}

/** 限制在 [min, max] 区间 */
export function clampMoney(v: Money, min: Money, max: Money): Money {
  return Math.min(Math.max(Math.round(v ?? 0), min), max);
}
