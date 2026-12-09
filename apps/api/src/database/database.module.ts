import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { existsSync, mkdirSync } from 'fs';
import { dirname, resolve } from 'path';
import { ALL_ENTITIES } from './entities';
import { OutboxService } from '../common/modules/outbox/outbox.service';
import { EventBus } from '../common/modules/mq/event-bus';
import { IdempotencyService } from '../common/modules/idempotency/idempotency.service';
import { DistributedLockService } from '../common/modules/lock/distributed-lock.service';

/**
 * 数据源模块。
 * 落地约束 #7：一服务一 schema、事实源唯一。
 * - mysql ：生产环境事实源
 * - sqljs ：本地/演示环境，纯 WASM SQLite，零原生编译依赖
 */
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const type = config.get<'mysql' | 'sqljs'>('database.type');
        const common = {
          entities: ALL_ENTITIES,
          synchronize: config.get<boolean>('database.synchronize'),
          logging: config.get<boolean>('database.logging'),
        };

        if (type === 'mysql') {
          return {
            type: 'mysql' as const,
            host: config.get<string>('database.host'),
            port: config.get<number>('database.port'),
            username: config.get<string>('database.username'),
            password: config.get<string>('database.password'),
            database: config.get<string>('database.database'),
            charset: 'utf8mb4',
            timezone: 'Z',
            ...common,
          };
        }

        const file = resolve(
          config.get<string>('database.sqliteFile') ?? 'data/ecommerce.sqlite',
        );
        const dir = dirname(file);
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

        return {
          type: 'sqljs' as const,
          location: file,
          autoSave: true,
          autoSaveInterval: 3000,
          sqlJsConfig: {
            locateFile: (wasmFile: string) =>
              require.resolve(`sql.js/dist/${wasmFile}`),
          },
          ...common,
        };
      },
    }),
    TypeOrmModule.forFeature(ALL_ENTITIES),
  ],
  providers: [OutboxService, IdempotencyService, DistributedLockService, EventBus],
  exports: [
    TypeOrmModule,
    OutboxService,
    IdempotencyService,
    DistributedLockService,
    EventBus,
  ],
})
export class DatabaseModule {}
