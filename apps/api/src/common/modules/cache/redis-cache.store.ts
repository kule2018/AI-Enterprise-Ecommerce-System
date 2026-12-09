import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { CacheStore } from './cache.interface';

/** 生产环境 Redis 实现（ioredis） */
@Injectable()
export class RedisCacheStore extends CacheStore implements OnModuleDestroy {
  private readonly logger = new Logger(RedisCacheStore.name);
  private client: Redis | null = null;

  constructor(config: ConfigService) {
    super();
    // 仅在真正启用 redis 模式时才建立连接，避免无谓的重连日志
    if (config.get<string>('redis.mode') !== 'redis') return;
    this.client = new Redis({
      host: config.get<string>('redis.host'),
      port: config.get<number>('redis.port'),
      password: config.get<string>('redis.password'),
      db: config.get<number>('redis.db'),
      maxRetriesPerRequest: 3,
      lazyConnect: false,
      retryStrategy: (times) => Math.min(times * 500, 5000),
    });
    this.client.on('error', (e) => this.logger.error(`Redis error: ${e.message}`));
  }

  private get conn(): Redis {
    if (!this.client) {
      throw new Error('Redis 未启用，请将 REDIS_MODE 配置为 redis');
    }
    return this.client;
  }

  async get(key: string): Promise<string | null> {
    return this.conn.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds && ttlSeconds > 0) {
      await this.conn.set(key, value, 'EX', ttlSeconds);
    } else {
      await this.conn.set(key, value);
    }
  }

  async setNx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    const res = await this.conn.set(key, value, 'EX', ttlSeconds, 'NX');
    return res === 'OK';
  }

  async del(key: string): Promise<void> {
    await this.conn.del(key);
  }

  async exists(key: string): Promise<boolean> {
    return (await this.conn.exists(key)) === 1;
  }

  async incrBy(key: string, delta: number): Promise<number> {
    return this.conn.incrby(key, delta);
  }

  async expire(key: string, ttlSeconds: number): Promise<void> {
    await this.conn.expire(key, ttlSeconds);
  }

  async ttl(key: string): Promise<number> {
    return this.conn.ttl(key);
  }

  async decrBySafe(key: string, delta: number, min: number): Promise<number | null> {
    const lua = `
      local cur = tonumber(redis.call('GET', KEYS[1]) or '0')
      local next = cur - tonumber(ARGV[1])
      if next < tonumber(ARGV[2]) then return nil end
      redis.call('SET', KEYS[1], next)
      return next
    `;
    const res = await this.conn.eval(lua, 1, key, String(delta), String(min));
    return res === null ? null : Number(res);
  }

  async hSet(key: string, field: string, value: string): Promise<void> {
    await this.conn.hset(key, field, value);
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    return this.conn.hgetall(key);
  }

  async hDel(key: string, field: string): Promise<void> {
    await this.conn.hdel(key, field);
  }

  async hDelKey(key: string): Promise<void> {
    await this.conn.del(key);
  }

  async keys(pattern: string): Promise<string[]> {
    return this.conn.keys(pattern);
  }

  async lock(key: string, ttlMs: number): Promise<string | null> {
    const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const ok = await this.setNx(`lock:${key}`, token, Math.ceil(ttlMs / 1000));
    return ok ? token : null;
  }

  async unlock(key: string, token: string): Promise<boolean> {
    const lua = `
      if redis.call('GET', KEYS[1]) == ARGV[1] then
        return redis.call('DEL', KEYS[1])
      else
        return 0
      end
    `;
    const res = await this.conn.eval(lua, 1, `lock:${key}`, token);
    return res === 1;
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.conn.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async flushAll(): Promise<void> {
    await this.conn.flushdb();
  }

  async onModuleDestroy(): Promise<void> {
    await this.client?.quit().catch(() => undefined);
  }
}
