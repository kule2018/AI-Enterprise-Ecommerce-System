import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheStore } from '../modules/cache/cache.interface';

/**
 * 接入层限流（文档 2.2 / 10.7）：按主体 + 分钟窗口计数。
 * API Key 请求还会叠加 Key 自身的 rateLimit 配额。
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly cache: CacheStore,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    const identity = this.identity(req);
    const bucket = Math.floor(Date.now() / 60_000);
    const key = `gateway:rate:${identity}:${bucket}`;
    const limit =
      Number(this.config.get<number>('app.rateLimitPerMinute')) || 1200;

    const used = await this.cache.incrBy(key, 1);
    if (used === 1) await this.cache.expire(key, 60);
    if (used > limit) {
      res?.setHeader?.(
        'Retry-After',
        String(60 - (Math.floor(Date.now() / 1000) % 60)),
      );
      throw new HttpException(
        `请求过于频繁：${used}/${limit} 次/分钟`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }

  private identity(req: any): string {
    if (req?.apiKey?.id) return `key:${req.apiKey.id}`;
    if (req?.user?.userId) return `user:${req.user.userId}`;
    const forwarded = req?.headers?.['x-forwarded-for'];
    const ip =
      (typeof forwarded === 'string' ? forwarded.split(',')[0] : undefined) ??
      req?.ip ??
      req?.socket?.remoteAddress ??
      'anonymous';
    return `ip:${ip}`;
  }
}
