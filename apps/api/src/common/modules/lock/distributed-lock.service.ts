import { Injectable, Logger } from '@nestjs/common';
import { CacheStore } from '../cache/cache.interface';

/**
 * 分布式锁服务：用于库存预占、优惠核销等并发敏感场景。
 */
@Injectable()
export class DistributedLockService {
  private readonly logger = new Logger(DistributedLockService.name);
  private readonly defaultTtlMs = 10_000;

  constructor(private readonly cache: CacheStore) {}

  async withLock<T>(
    key: string,
    fn: () => Promise<T>,
    ttlMs: number = this.defaultTtlMs,
  ): Promise<T> {
    const token = await this.cache.lock(key, ttlMs);
    if (!token) {
      throw new Error(`获取分布式锁失败: ${key}`);
    }
    try {
      return await fn();
    } finally {
      const released = await this.cache.unlock(key, token);
      if (!released) {
        this.logger.warn(`分布式锁释放失败(可能已超时自动释放): ${key}`);
      }
    }
  }

  /** 尝试加锁，失败返回 null（用于"抢锁成功才处理"的场景） */
  async tryLock(
    key: string,
    ttlMs: number = this.defaultTtlMs,
  ): Promise<(() => Promise<void>) | null> {
    const token = await this.cache.lock(key, ttlMs);
    if (!token) return null;
    return async () => {
      await this.cache.unlock(key, token);
    };
  }
}
