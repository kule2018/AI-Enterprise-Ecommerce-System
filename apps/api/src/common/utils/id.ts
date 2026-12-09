import { randomBytes, randomUUID } from 'crypto';

/** ULID 风格的单调递增 ID（按时间前缀排序，便于分片与归档） */
export function generateId(prefix = ''): string {
  const now = Date.now().toString(36).padStart(9, '0');
  const rand = randomBytes(8).toString('hex');
  const id = `${now}${rand}`;
  return prefix ? `${prefix}_${id}` : id;
}

export function uuid(): string {
  return randomUUID();
}

/** 生成带业务前缀的单据号，如 ORD20260808XXXX */
export function generateBizNo(prefix: string): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}${ymd}${rand}`;
}
