import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CacheStore } from '../cache/cache.interface';

/**
 * 分片键策略（文档 25.1）。
 *
 * 首选分片键必须出现在绝大多数查询条件中，否则退化为全分片扫描。
 * 单据内的关联数据必须同分片，避免跨分片事务。
 */
export enum ShardStrategy {
  /** 订单：按 user_id 路由，高频查询以用户为中心 */
  ORDER_BY_USER = 'ORDER_BY_USER',
  /** 订单行：随订单分片，保证单据内关联数据同分片 */
  ORDER_ITEM_WITH_ORDER = 'ORDER_ITEM_WITH_ORDER',
  /** 支付单/退款单：按 order_id 与订单强关联 */
  PAYMENT_BY_ORDER = 'PAYMENT_BY_ORDER',
  /** 库存：按 sku_id 路由，预占/扣减以 SKU 为核心 */
  STOCK_BY_SKU = 'STOCK_BY_SKU',
  /** 审计日志：tenant_id + 时间 */
  AUDIT_BY_TENANT = 'AUDIT_BY_TENANT',
  /** 消息表/死信：按时间滚动 */
  MESSAGE_BY_TIME = 'MESSAGE_BY_TIME',
}

/** 分片键策略 → 抽取规则。时间类策略按自然月取模，其余按 key 本身哈希。 */
const STRATEGY_EXTRACT: Record<ShardStrategy, (key: string) => string> = {
  [ShardStrategy.ORDER_BY_USER]: (k) => `user:${k}`,
  [ShardStrategy.ORDER_ITEM_WITH_ORDER]: (k) => `order:${k}`,
  [ShardStrategy.PAYMENT_BY_ORDER]: (k) => `order:${k}`,
  [ShardStrategy.STOCK_BY_SKU]: (k) => `sku:${k}`,
  [ShardStrategy.AUDIT_BY_TENANT]: (k) => `tenant:${k.slice(0, 7)}`,
  [ShardStrategy.MESSAGE_BY_TIME]: (k) => `month:${k.slice(0, 7)}`,
};

export interface ShardRoute {
  shardId: number;
  physicalDb: string;
}

/**
 * 统一分片路由层（文档 25.2）。
 *
 * - shardKey → shardId：md5 摘要取模，稳定可复现；
 * - 分片数固定（默认 16），通过 SHARD_COUNT 覆盖；
 * - 逻辑分片 → 物理库映射，扩容不做物理迁移，靠映射错峰搬迁；
 * - 路由表存 CacheStore 并本地缓存，避免路由表本身成为瓶颈。
 */
@Injectable()
export class ShardRouterService {
  private readonly logger = new Logger(ShardRouterService.name);
  private readonly shardCount: number;
  private readonly localCache = new Map<string, { route: ShardRoute; expireAt: number }>();
  private readonly localTtlMs = 30_000;
  private readonly cachePrefix = 'shard:route:';
  private physicalDbMap: Map<number, string>;

  constructor(private readonly cache: CacheStore) {
    const configured = Number(process.env.SHARD_COUNT ?? 16);
    this.shardCount = Number.isInteger(configured) && configured > 0 ? configured : 16;
    this.physicalDbMap = this.parseDbMap(process.env.SHARD_DB_MAP);
  }

  /** 解析 SHARD_DB_MAP=0:db_a,1:db_a,2:db_b 形式的环境变量 */
  private parseDbMap(raw?: string): Map<number, string> {
    const map = new Map<number, string>();
    if (!raw) return map;
    for (const pair of raw.split(',')) {
      const [id, db] = pair.split(':').map((v) => v?.trim());
      const shardId = Number(id);
      if (Number.isInteger(shardId) && shardId >= 0 && shardId < this.shardCount && db) {
        map.set(shardId, db);
      }
    }
    return map;
  }

  /** 取分片数 */
  getShardCount(): number {
    return this.shardCount;
  }

  /** 稳定哈希：md5 前 8 位十六进制转整数后取模 */
  private hash(rawKey: string): number {
    const digest = createHash('md5').update(rawKey).digest('hex').slice(0, 8);
    return parseInt(digest, 16) % this.shardCount;
  }

  /**
   * 路由：shardKey → shardId + 物理库。
   * 两级缓存：进程内 Map → CacheStore。
   */
  async resolve(shardKey: string, strategy: ShardStrategy = ShardStrategy.ORDER_BY_USER): Promise<ShardRoute> {
    const extractor = STRATEGY_EXTRACT[strategy] ?? STRATEGY_EXTRACT[ShardStrategy.ORDER_BY_USER];
    const normalized = extractor(shardKey);
    const cacheKey = `${this.cachePrefix}${strategy}:${normalized}`;

    // L1：本地缓存
    const local = this.localCache.get(cacheKey);
    if (local && local.expireAt > Date.now()) {
      return local.route;
    }

    // L2：分布式缓存
    const cached = await this.cache.get(cacheKey).catch(() => null);
    if (cached) {
      try {
        const route = JSON.parse(cached) as ShardRoute;
        this.setLocal(cacheKey, route);
        return route;
      } catch {
        // 缓存内容损坏，重新计算
      }
    }

    const shardId = this.hash(normalized);
    const route: ShardRoute = {
      shardId,
      physicalDb: this.physicalDbOf(shardId),
    };
    await this.cache.set(cacheKey, JSON.stringify(route), 30).catch(() => undefined);
    this.setLocal(cacheKey, route);
    return route;
  }

  private setLocal(cacheKey: string, route: ShardRoute): void {
    this.localCache.set(cacheKey, { route, expireAt: Date.now() + this.localTtlMs });
    // 简单容量控制，防止本地缓存无限增长
    if (this.localCache.size > 5000) {
      const now = Date.now();
      for (const [key, value] of this.localCache) {
        if (value.expireAt <= now) this.localCache.delete(key);
      }
      if (this.localCache.size > 5000) {
        const first = this.localCache.keys().next().value;
        if (first) this.localCache.delete(first);
      }
    }
  }

  /** 逻辑分片 → 物理库标识。默认全部指向当前默认库（单库形态）。 */
  physicalDbOf(shardId: number): string {
    return this.physicalDbMap.get(shardId) ?? 'default';
  }

  /** 批量路由，返回 id → shardId 映射，供跨片并行查询使用 */
  async shardKeysOf(ids: string[], strategy: ShardStrategy): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    const unique = Array.from(new Set(ids));
    // 避免并发出问题，顺序解析（每次都是 O(1) 哈希）
    for (const id of unique) {
      const route = await this.resolve(id, strategy);
      result.set(id, route.shardId);
    }
    return result;
  }

  /**
   * 生成可注入 TypeORM QueryBuilder 的路由条件。
   * 当前单库形态下按「分表后缀」方式注入条件：把 shardKey 的哈希值作为路由字段。
   */
  shardCondition(column: string, shardKey: string, strategy: ShardStrategy): { sql: string; params: Record<string, any> } {
    const extractor = STRATEGY_EXTRACT[strategy] ?? STRATEGY_EXTRACT[ShardStrategy.ORDER_BY_USER];
    return {
      sql: `${column} = :shardKey`,
      params: { shardKey: extractor(shardKey) },
    };
  }

  /** 清空本地缓存（路由表变更时调用） */
  invalidate(): void {
    this.localCache.clear();
    this.logger.log('分片路由本地缓存已清空');
  }
}
