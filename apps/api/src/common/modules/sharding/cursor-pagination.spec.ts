import { BadRequestException } from '@nestjs/common';
import { buildCursorPage, decodeCursor, encodeCursor } from './cursor-pagination';

describe('游标分页（文档 25.3：避免深分页）', () => {
  it('编解码往返一致', () => {
    const cursor = encodeCursor({ v: 1, k: '2026-01-01T00:00:00.000Z', id: 'ord_1' });
    const payload = decodeCursor(cursor);
    expect(payload.k).toBe('2026-01-01T00:00:00.000Z');
    expect(payload.id).toBe('ord_1');
  });

  it('游标为 base64url，不含 +/= 字符', () => {
    const cursor = encodeCursor({ v: 1, k: 'x?&/=+' });
    expect(cursor).not.toMatch(/[+/=]/);
  });

  it('非法游标抛 400', () => {
    expect(() => decodeCursor('not-a-cursor')).toThrow(BadRequestException);
    expect(() => decodeCursor(Buffer.from('{"v":2,"k":"x"}').toString('base64url'))).toThrow(BadRequestException);
  });

  it('hasMore 与 nextCursor 正确', () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({ id: `id-${i}`, createdAt: `2026-01-0${i + 1}` }));
    const page = buildCursorPage(rows, { limit: 5, sortField: 'createdAt', idField: 'id' });
    expect(page.list).toHaveLength(5);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).not.toBeNull();
    const decoded = decodeCursor(page.nextCursor!);
    expect(decoded.k).toBe('2026-01-05');
    expect(decoded.id).toBe('id-4');
  });

  it('无更多数据时 nextCursor 为 null', () => {
    const rows = [{ id: 'a', createdAt: '2026-01-01' }];
    const page = buildCursorPage(rows, { limit: 5, sortField: 'createdAt', idField: 'id' });
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
  });
});
