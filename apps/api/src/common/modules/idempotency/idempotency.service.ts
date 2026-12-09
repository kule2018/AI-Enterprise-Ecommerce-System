import { Injectable, Logger } from '@nestjs/common';
import { CacheStore } from '../cache/cache.interface';

export interface IdempotencyRecord<T = any> {
  key: string;
  status: 'PROCESSING' | 'COMPLETED';
  result?: T;
  createdAt: number;
}

/**
 * 幂等服务：落地约束 #1「交易写操作一律幂等（幂等键 + 唯一约束 + 状态前置校验）」。
 * 第一层：幂等键缓存（Redis）。
 */
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);
  private readonly ttlSeconds = 24 * 60 * 60;

  private buildKey(scope: string, key: string): string {
    return `idemp:${scope}:${key}`;
  }

  /** 尝试占位；返回 false 表示已存在相同幂等键的进行中/已完成请求 */
  async begin(scope: string, key: string): Promise<boolean> {
    const full = this.buildKey(scope, key);
    const ok = await this.cache.setNx(
      full,
      JSON.stringify({ status: 'PROCESSING', createdAt: Date.now() }),
      this.ttlSeconds,
    );
    if (!ok) {
      this.logger.debug(`幂等键命中，忽略重复请求: ${scope}:${key}`);
    }
    return ok;
  }

  async complete<T>(scope: string, key: string, result: T): Promise<void> {
    await this.cache.set(
      this.buildKey(scope, key),
      JSON.stringify({ status: 'COMPLETED', result, createdAt: Date.now() }),
      this.ttlSeconds,
    );
  }

  async get<T>(scope: string, key: string): Promise<IdempotencyRecord<T> | null> {
    const raw = await this.cache.get(this.buildKey(scope, key));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as IdempotencyRecord<T>;
    } catch {
      return null;
    }
  }

  async release(scope: string, key: string): Promise<void> {
    await this.cache.del(this.buildKey(scope, key));
  }

  constructor(private readonly cache: CacheStore) {}
}
