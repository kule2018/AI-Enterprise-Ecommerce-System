import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { CacheStore } from '../modules/cache/cache.interface';
import { sha256 } from '../utils/crypto';
import { UserService } from '../../modules/user/user.service';
import type { AuthUser } from './jwt-auth.guard';

export interface ApiKeyAuthResult {
  user: AuthUser;
  scopes: string[];
  rateLimit: number;
  keyId: string;
}

/**
 * API Key 签名鉴权（文档 4.4 / 10.7）。
 *
 * 请求头：
 *   X-Api-Key: <key>
 *   X-Api-Timestamp: <unix ms>
 *   X-Api-Nonce: <一次性随机串>
 *   X-Api-Signature: HMAC-SHA256(secret, METHOD + "\n" + PATH + "\n" + TIMESTAMP + "\n" + NONCE + "\n" + SHA256(body))
 *
 * 时间窗 + nonce 防重放；rateLimit 为每分钟调用配额。
 */
@Injectable()
export class ApiKeyAuthService {
  private readonly logger = new Logger(ApiKeyAuthService.name);
  /** 签名时间窗（5 分钟） */
  private readonly maxSkewMs = 5 * 60 * 1000;

  constructor(
    private readonly userService: UserService,
    private readonly cache: CacheStore,
  ) {}

  buildSignature(
    secret: string,
    method: string,
    path: string,
    timestamp: string,
    nonce: string,
    bodyHash: string,
  ): string {
    return createHmac('sha256', secret)
      .update(
        `${method.toUpperCase()}\n${path}\n${timestamp}\n${nonce}\n${bodyHash}`,
      )
      .digest('hex');
  }

  /** 校验签名并返回 Key 主体；失败直接抛出认证/限流异常 */
  async verify(req: any): Promise<ApiKeyAuthResult> {
    const key = String(req.headers?.['x-api-key'] ?? '');
    const timestamp = String(req.headers?.['x-api-timestamp'] ?? '');
    const nonce = String(req.headers?.['x-api-nonce'] ?? '');
    const signature = String(req.headers?.['x-api-signature'] ?? '');
    if (!key || !timestamp || !nonce || !signature) {
      throw new UnauthorizedException('API Key 签名请求头不完整');
    }

    const ts = Number(timestamp);
    if (!Number.isFinite(ts)) {
      throw new UnauthorizedException('API Key 时间戳格式错误');
    }
    if (Math.abs(Date.now() - ts) > this.maxSkewMs) {
      throw new UnauthorizedException('API Key 签名已过期');
    }

    const apiKey = await this.userService.findApiKey(key);
    if (!apiKey || !apiKey.enabled) {
      throw new UnauthorizedException('API Key 无效或已吊销');
    }
    if (apiKey.expiresAt && apiKey.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('API Key 已过期');
    }

    const bodyHash = sha256(this.rawBody(req));
    const path =
      req.originalUrl?.split('?')[0] ??
      req.url?.split('?')[0] ??
      '';
    const expected = this.buildSignature(
      apiKey.secret,
      req.method ?? 'GET',
      path,
      timestamp,
      nonce,
      bodyHash,
    );
    if (!this.safeEqual(expected, signature)) {
      this.logger.warn(`API Key 签名不匹配: key=${key}`);
      throw new UnauthorizedException('API Key 签名校验失败');
    }

    // nonce 在时间窗 + 60 秒内不可重复使用
    const replayKey = `apikey:nonce:${apiKey.id}:${nonce}`;
    const fresh = await this.cache.setNx(
      replayKey,
      '1',
      Math.ceil(this.maxSkewMs / 1000) + 60,
    );
    if (!fresh) {
      throw new UnauthorizedException('API Key nonce 不可重复使用');
    }

    const scopes = apiKey.scopes
      ? apiKey.scopes.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    const rateLimit = apiKey.rateLimit > 0 ? apiKey.rateLimit : 600;
    await this.enforceRateLimit(apiKey.id, rateLimit);
    await this.userService.markApiKeyUsed(apiKey.id);

    const owner = apiKey.ownerId
      ? await this.userService.findById(apiKey.ownerId)
      : null;
    let auth: AuthUser;
    if (owner) {
      const info = await this.userService.buildAuthUser(owner);
      auth = {
        ...info,
        jti: apiKey.id,
        permissions: this.intersectScopes(info.permissions, scopes),
      };
    } else {
      auth = {
        userId: apiKey.ownerId ?? `apikey:${apiKey.id}`,
        username: `apikey:${key}`,
        tenantId: apiKey.tenantId,
        orgId: null,
        userType: 'API_KEY',
        roles: [],
        permissions: scopes,
        dataScope: 'TENANT',
        jti: apiKey.id,
      };
    }

    return { user: auth, scopes, rateLimit, keyId: apiKey.id };
  }

  /** 模拟请求（WS 握手等无原始 body 场景）计算签名，便于客户端复用同一算法 */
  sign(
    secret: string,
    method: string,
    path: string,
    timestamp: string,
    nonce: string,
    body: string,
  ): string {
    return this.buildSignature(secret, method, path, timestamp, nonce, sha256(body));
  }

  private async enforceRateLimit(keyId: string, rateLimit: number): Promise<void> {
    const minute = Math.floor(Date.now() / 60_000);
    const key = `apikey:rate:${keyId}:${minute}`;
    const used = await this.cache.incrBy(key, 1);
    if (used === 1) await this.cache.expire(key, 60);
    if (used > rateLimit) {
      throw new HttpException(
        `API Key 调用配额超限：${used}/${rateLimit} 次/分钟`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private intersectScopes(permissions: string[], scopes: string[]): string[] {
    if (scopes.length === 0) return permissions;
    return permissions.filter((p) => p === '*' || scopes.includes(p));
  }

  private rawBody(req: any): string {
    if (typeof req.rawBody === 'string') return req.rawBody;
    if (Buffer.isBuffer(req.rawBody)) return req.rawBody.toString('utf8');
    if (typeof req.body === 'string') return req.body;
    if (req.body && Object.keys(req.body).length > 0) {
      return JSON.stringify(req.body);
    }
    return '';
  }

  private safeEqual(a: string, b: string): boolean {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    if (ba.length !== bb.length) return false;
    return timingSafeEqual(ba, bb);
  }
}
