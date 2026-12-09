/**
 * 缓存/分布式存储抽象接口。
 * 落地约束：Redis 承担热点缓存、原子扣减、幂等键、分布式锁。
 * 内存实现用于本地开发与 CI，ioredis 实现用于生产。
 * 抽象类同时作为 DI token 使用。
 */
export abstract class CacheStore {
  abstract get(key: string): Promise<string | null>;
  abstract set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  abstract setNx(key: string, value: string, ttlSeconds: number): Promise<boolean>;
  abstract del(key: string): Promise<void>;
  abstract exists(key: string): Promise<boolean>;
  abstract incrBy(key: string, delta: number): Promise<number>;
  abstract expire(key: string, ttlSeconds: number): Promise<void>;
  abstract ttl(key: string): Promise<number>;
  /** 原子扣减（库存场景），返回剩余值；不足时返回 null */
  abstract decrBySafe(key: string, delta: number, min: number): Promise<number | null>;
  /** 哈希操作 */
  abstract hSet(key: string, field: string, value: string): Promise<void>;
  abstract hGetAll(key: string): Promise<Record<string, string>>;
  abstract hDel(key: string, field: string): Promise<void>;
  abstract hDelKey(key: string): Promise<void>;
  /** 按前缀扫描键 */
  abstract keys(pattern: string): Promise<string[]>;
  /** 分布式锁：返回 token 或 null */
  abstract lock(key: string, ttlMs: number): Promise<string | null>;
  abstract unlock(key: string, token: string): Promise<boolean>;
  abstract ping(): Promise<boolean>;
  abstract flushAll(): Promise<void>;
}
