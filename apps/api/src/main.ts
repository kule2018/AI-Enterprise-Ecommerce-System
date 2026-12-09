import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { SeedService } from './database/seeds/seed.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn'],
    // 开放平台 API Key 签名需要对原始 body 计算 SHA256
    rawBody: true,
  });
  const config = app.get(ConfigService);

  app.setGlobalPrefix(config.get<string>('app.prefix') ?? '/api');
  app.enableCors({
    origin: config.get<string>('app.webOrigin')?.split(',') ?? true,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      // 不剔除未知属性：DTO 未使用 class-validator 装饰器时白名单会清空 body
      whitelist: false,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 初始化数据库与种子数据
  const seedService = app.get(SeedService);
  await seedService.run();

  const port = config.get<number>('app.port') ?? 3000;
  await app.listen(port, '0.0.0.0');

  const logger = new Logger('Bootstrap');
  logger.log(`API 服务已启动: http://localhost:${port}${config.get('app.prefix')}`);
  logger.log(`数据库模式: ${config.get('database.type')}`);
  logger.log(`缓存模式: ${config.get('redis.mode')} | 消息模式: ${config.get('mq.mode')}`);
}

bootstrap().catch((e) => {
  // eslint-disable-next-line no-console
  console.error('服务启动失败', e);
  process.exit(1);
});
