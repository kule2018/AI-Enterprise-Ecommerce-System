import { BadRequestException } from '@nestjs/common';
import { SelectQueryBuilder } from 'typeorm';

/**
 * 游标分页（文档 25.3）。
 *
 * 深分页 LIMIT offset 在跨分片查询中会拖垮数据库，
 * 改造为「游标 + 上一页最大 ID」的 keyset pagination。
 */

export interface CursorPayload {
  v: number;
  /** 上一页最后一条记录的排序键值（时间字符串或 ID） */
  k: string;
  /** 上一页最后一条记录的 ID，用于同排序值时打破平局 */
  id?: string;
}

export interface CursorPage<T> {
  list: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

/** 编码为 base64url，避免 URL 中出现 +/=*/
export function encodeCursor(payload: CursorPayload): string {
  const json = JSON.stringify({ v: 1, ...payload });
  return Buffer.from(json, 'utf8').toString('base64url');
}

/** 解码游标，非法游标抛 400 */
export function decodeCursor(cursor: string): CursorPayload {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as CursorPayload;
    if (parsed.v !== 1 || typeof parsed.k !== 'string') {
      throw new Error('invalid cursor version or key');
    }
    return parsed;
  } catch {
    throw new BadRequestException('分页游标无效');
  }
}

export interface ApplyCursorOptions {
  cursor?: string;
  limit: number;
  sortField: string;
  idField?: string;
  /** QueryBuilder 的别名前缀，默认使用 sortField 传入的别名 */
  alias?: string;
}

/**
 * 对 QueryBuilder 应用游标分页。
 *
 * 追加 WHERE (sortField, idField) < (:cursorSort, :cursorId) 条件，
 * 按 sortField DESC, idField DESC 排序，多取一条用于判断 hasMore。
 */
export function applyCursor<T>(
  qb: SelectQueryBuilder<T>,
  opts: ApplyCursorOptions,
): { qb: SelectQueryBuilder<T>; decode: () => CursorPayload | null } {
  const { cursor, limit, sortField, idField } = opts;
  const normalizedLimit = Math.min(Math.max(Math.trunc(limit) || 20, 1), 100);

  let payload: CursorPayload | null = null;
  if (cursor) {
    payload = decodeCursor(cursor);
    if (idField) {
      qb.andWhere(
        `(${sortField} < :cursorSort OR (${sortField} = :cursorSort AND ${idField} < :cursorId))`,
        { cursorSort: payload.k, cursorId: payload.id ?? '' },
      );
    } else {
      qb.andWhere(`${sortField} < :cursorSort`, { cursorSort: payload.k });
    }
  }

  qb.orderBy(sortField, 'DESC');
  if (idField) qb.addOrderBy(idField, 'DESC');
  qb.limit(normalizedLimit + 1);

  return { qb, decode: () => payload };
}

/** 从多取一条的结果集中提取当前页与下一页游标 */
export function buildCursorPage<T extends Record<string, any>>(
  rows: T[],
  opts: { limit: number; sortField: string; idField?: string },
): CursorPage<T> {
  const limit = Math.min(Math.max(Math.trunc(opts.limit) || 20, 1), 100);
  const hasMore = rows.length > limit;
  const list = hasMore ? rows.slice(0, limit) : rows;
  let nextCursor: string | null = null;
  if (hasMore && list.length > 0) {
    const last = list[list.length - 1] as any;
    const sortValue = last[opts.sortField];
    if (sortValue !== undefined && sortValue !== null) {
      nextCursor = encodeCursor({
        v: 1,
        k: sortValue instanceof Date ? sortValue.toISOString() : String(sortValue),
        id: opts.idField ? String(last[opts.idField] ?? '') : undefined,
      });
    }
  }
  return { list, nextCursor, hasMore };
}
