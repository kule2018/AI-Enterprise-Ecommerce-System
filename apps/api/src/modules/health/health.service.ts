import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CacheStore } from '../../common/modules/cache/cache.interface';

export interface HealthCheckItem {
  name: string;
  status: 'up' | 'down';
  latencyMs: number;
  error?: string;
}

export interface LivenessResult {
  status: 'ok';
  uptimeSeconds: number;
  timestamp: string;
  version: string;
}

export interface ReadinessResult {
  status: 'ok' | 'degraded';
  checks: HealthCheckItem[];
  timestamp: string;
}

/**
 * 健康检查（文档 26.4）。
 *
 * - 存活探针：进程存活即通过，绝不依赖外部组件。
 * - 就绪探针：检查数据库与缓存，依赖异常时返回 degraded（HTTP 503），
 *   但不影响存活探针，容器不会被立即重启。
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);
  private readonly startedAt = Date.now();
  private readonly timeoutMs = 2000;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly cache: CacheStore,
  ) {}

  /** 存活探针：只看进程是否还在 */
  checkLiveness(): LivenessResult {
    return {
      status: 'ok',
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      timestamp: new Date().toISOString(),
      version: process.env.APP_VERSION ?? 'dev',
    };
  }

  /** 就绪探针：检查关键依赖 */
  async checkReadiness(): Promise<ReadinessResult> {
    const [db, cache] = await Promise.all([
      this.withTimeout('database', async () => {
        await this.dataSource.query('SELECT 1');
      }),
      this.withTimeout('cache', async () => {
        const ok = await this.cache.ping();
        if (!ok) throw new Error('ping 返回 false');
      }),
    ]);

    const checks = [db, cache];
    const status = checks.some((c) => c.status === 'down') ? 'degraded' : 'ok';
    return { status, checks, timestamp: new Date().toISOString() };
  }

  /** 带超时与计时包装的单项检查 */
  private async withTimeout(name: string, fn: () => Promise<void>): Promise<HealthCheckItem> {
    const startedAt = Date.now();
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`${name} 检查超时`)), this.timeoutMs);
        }),
      ]);
      return { name, status: 'up', latencyMs: Date.now() - startedAt };
    } catch (e) {
      const error = (e as Error)?.message ?? String(e);
      this.logger.warn(`就绪检查失败: ${name} - ${error}`);
      return { name, status: 'down', latencyMs: Date.now() - startedAt, error };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
