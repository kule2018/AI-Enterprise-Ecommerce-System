import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheStore } from './cache.interface';
import { MemoryCacheStore } from './memory-cache.store';
import { RedisCacheStore } from './redis-cache.store';

/**
 * 缓存模块：按 REDIS_MODE 注入 memory / redis 两种实现。
 */
@Global()
@Module({
  providers: [
    MemoryCacheStore,
    RedisCacheStore,
    {
      provide: CacheStore,
      inject: [ConfigService, MemoryCacheStore, RedisCacheStore],
      useFactory: (
        config: ConfigService,
        memory: MemoryCacheStore,
        redis: RedisCacheStore,
      ): CacheStore =>
        config.get<string>('redis.mode') === 'redis' ? redis : memory,
    },
  ],
  exports: [CacheStore],
})
export class CacheModule {}
