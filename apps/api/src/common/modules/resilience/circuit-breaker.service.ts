import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheStore } from '../cache/cache.interface';

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  cooldownMs?: number;
  timeoutMs?: number;
}

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

/** 基于 CacheStore 的轻量熔断器：支持关闭、打开、半开探测与超时。 */
@Injectable()
export class CircuitBreakerService {
  private readonly logger = new Logger(CircuitBreakerService.name);

  constructor(
    private readonly cache: CacheStore,
    private readonly config: ConfigService,
  ) {}

  async execute<T>(
    key: string,
    fn: () => Promise<T>,
    options: CircuitBreakerOptions = {},
  ): Promise<T> {
    const configuredThreshold = Number(
      this.config.get('app.circuitFailureThreshold'),
    );
    const configuredCooldown = Number(this.config.get('app.circuitCooldownMs'));
    const threshold =
      options.failureThreshold ??
      (Number.isFinite(configuredThreshold) && configuredThreshold > 0
        ? configuredThreshold
        : 5);
    const cooldownMs =
      options.cooldownMs ??
      (Number.isFinite(configuredCooldown) && configuredCooldown > 0
        ? configuredCooldown
        : 30_000);
    const timeoutMs = options.timeoutMs ?? 15_000;
    const cooldownSec = Math.max(1, Math.ceil(cooldownMs / 1000));
    const stateKey = `circuit:${key}:state`;
    const failKey = `circuit:${key}:failures`;
    const probeKey = `circuit:${key}:probe`;

    if ((await this.cache.get(stateKey)) === 'OPEN') {
      throw new ServiceUnavailableException(`依赖 ${key} 已熔断`);
    }
    // 只允许一个半开探测请求进入
    if (!(await this.cache.setNx(probeKey, '1', cooldownSec))) {
      throw new ServiceUnavailableException(`依赖 ${key} 正在半开探测`);
    }

    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`依赖 ${key} 调用超时 ${timeoutMs}ms`)),
            timeoutMs,
          );
        }),
      ]);
      await this.cache.del(failKey);
      await this.cache.del(stateKey);
      await this.cache.del(probeKey);
      return result;
    } catch (error) {
      await this.cache.del(probeKey);
      const failures = await this.cache.incrBy(failKey, 1);
      if (failures === 1) await this.cache.expire(failKey, cooldownSec * 2);
      if (failures >= threshold) {
        await this.cache.set(stateKey, 'OPEN', cooldownSec);
        await this.cache.del(failKey);
        this.logger.warn(`熔断器打开: ${key} failures=${failures}`);
        throw new ServiceUnavailableException(`依赖 ${key} 已熔断`);
      }
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async getState(key: string): Promise<{
    state: CircuitState;
    failures: number;
  }> {
    if ((await this.cache.get(`circuit:${key}:state`)) === 'OPEN') {
      return { state: 'OPEN', failures: 0 };
    }
    if (await this.cache.exists(`circuit:${key}:probe`)) {
      return { state: 'HALF_OPEN', failures: 0 };
    }
    const raw = await this.cache.get(`circuit:${key}:failures`);
    return { state: 'CLOSED', failures: Number(raw ?? 0) };
  }

  async reset(key: string): Promise<void> {
    await this.cache.del(`circuit:${key}:state`);
    await this.cache.del(`circuit:${key}:failures`);
    await this.cache.del(`circuit:${key}:probe`);
  }
}
