import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn'],
  });
  const config = app.get(ConfigService);

  app.setGlobalPrefix('/agent');
  app.enableCors({ origin: true, credentials: true });

  const port = config.get<number>('ai.agentPort') ?? 3100;
  await app.listen(port, '0.0.0.0');

  const logger = new Logger('AiAgent');
  logger.log(`AI Agent 平面已启动: http://localhost:${port}/agent`);
  logger.log(`LLM Provider: ${config.get('ai.provider')}`);
  logger.log(`Gateway: ${config.get('ai.gatewayBaseUrl')}`);
}

bootstrap().catch((e) => {
  // eslint-disable-next-line no-console
  console.error('AI Agent 启动失败', e);
  process.exit(1);
});
