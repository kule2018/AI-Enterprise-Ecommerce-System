import { Injectable } from '@nestjs/common';
import { CacheStore } from './cache.interface';

interface Entry {
  value: string;
  expireAt: number | null;
}

/**
 * 进程内内存缓存实现：零依赖、可用于本地开发与 CI。
 * 注意：多实例部署时需切换到 Redis 实现以保证分布式语义。
 */
@Injectable()
export class MemoryCacheStore extends CacheStore {
  private readonly store = new Map<string, Entry>();
  private readonly hashes = new Map<string, Map<string, string>>();

  private isExpired(entry: Entry): boolean {
    return entry.expireAt !== null && entry.expireAt <= Date.now();
  }

  private cleanup(key: string): void {
    const entry = this.store.get(key);
    if (entry && this.isExpired(entry)) this.store.delete(key);
  }

  async get(key: string): Promise<string | null> {
    this.cleanup(key);
    return this.store.get(key)?.value ?? null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const ttl = ttlSeconds && ttlSeconds > 0 ? ttlSeconds : null;
    this.store.set(key, {
      value,
      expireAt: ttl ? Date.now() + ttl * 1000 : null,
    });
  }

  async setNx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    this.cleanup(key);
    if (this.store.has(key)) return false;
    await this.set(key, value, ttlSeconds);
    return true;
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
    this.hashes.delete(key);
  }

  async exists(key: string): Promise<boolean> {
    this.cleanup(key);
    return this.store.has(key);
  }

  async incrBy(key: string, delta: number): Promise<number> {
    const current = Number((await this.get(key)) ?? 0);
    const next = current + delta;
    await this.set(key, String(next));
    return next;
  }

  async expire(key: string, ttlSeconds: number): Promise<void> {
    const entry = this.store.get(key);
    if (!entry) return;
    entry.expireAt = Date.now() + ttlSeconds * 1000;
  }

  async ttl(key: string): Promise<number> {
    const entry = this.store.get(key);
    if (!entry) return -2;
    if (entry.expireAt === null) return -1;
    const remain = Math.ceil((entry.expireAt - Date.now()) / 1000);
    return remain > 0 ? remain : -2;
  }

  async decrBySafe(key: string, delta: number, min: number): Promise<number | null> {
    const current = Number((await this.get(key)) ?? 0);
    const next = current - delta;
    if (next < min) return null;
    await this.set(key, String(next));
    return next;
  }

  async hSet(key: string, field: string, value: string): Promise<void> {
    if (!this.hashes.has(key)) this.hashes.set(key, new Map());
    this.hashes.get(key)!.set(field, value);
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    const map = this.hashes.get(key);
    if (!map) return {};
    return Object.fromEntries(map.entries());
  }

  async hDel(key: string, field: string): Promise<void> {
    this.hashes.get(key)?.delete(field);
  }

  async hDelKey(key: string): Promise<void> {
    this.hashes.delete(key);
  }

  async keys(pattern: string): Promise<string[]> {
    const regex = new RegExp(
      `^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`,
    );
    const result: string[] = [];
    for (const key of this.store.keys()) {
      this.cleanup(key);
      if (this.store.has(key) && regex.test(key)) result.push(key);
    }
    for (const key of this.hashes.keys()) {
      if (regex.test(key) && !result.includes(key)) result.push(key);
    }
    return result;
  }

  async lock(key: string, ttlMs: number): Promise<string | null> {
    const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const ok = await this.setNx(`lock:${key}`, token, Math.ceil(ttlMs / 1000));
    return ok ? token : null;
  }

  async unlock(key: string, token: string): Promise<boolean> {
    const current = await this.get(`lock:${key}`);
    if (current === token) {
      await this.del(`lock:${key}`);
      return true;
    }
    return false;
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async flushAll(): Promise<void> {
    this.store.clear();
    this.hashes.clear();
  }
}
