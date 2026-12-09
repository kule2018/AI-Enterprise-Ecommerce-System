import { Global, Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { ShardRouterService } from './shard-router.service';

/**
 * 分片路由模块：全局提供 shardKey → shardId 路由能力。
 * 文档 25.2：中间件在 DAO 层自动注入路由条件。
 */
@Global()
@Module({
  imports: [CacheModule],
  providers: [ShardRouterService],
  exports: [ShardRouterService],
})
export class ShardRoutingModule {}
