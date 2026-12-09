import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UserService, AuthUserInfo } from './user.service';
import { CacheStore } from '../../common/modules/cache/cache.interface';
import { randomUUID } from 'crypto';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/**
 * 认证服务：签发 access/refresh token。
 * refresh token 存 Redis，支持主动吊销与轮换。
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly userService: UserService,
    private readonly cache: CacheStore,
  ) {}

  async issueTokens(user: AuthUserInfo): Promise<TokenPair> {
    const jti = randomUUID();
    const accessSecret = this.config.get<string>('jwt.secret');
    const refreshSecret = this.config.get<string>('jwt.refreshSecret');
    const accessExpiresIn = this.config.get<string>('jwt.accessExpiresIn');
    const refreshExpiresIn = this.config.get<string>('jwt.refreshExpiresIn');

    const payload = {
      sub: user.userId,
      username: user.username,
      tenantId: user.tenantId,
      orgId: user.orgId,
      userType: user.userType,
      roles: user.roles,
      permissions: user.permissions,
      dataScope: user.dataScope,
    };

    const accessToken = await this.jwtService.signAsync(
      { ...payload, jti },
      { secret: accessSecret, expiresIn: accessExpiresIn as any },
    );
    const refreshToken = await this.jwtService.signAsync(
      { sub: user.userId, jti: `${jti}:refresh`, type: 'refresh' },
      { secret: refreshSecret, expiresIn: refreshExpiresIn as any },
    );

    // 存储 refresh token 便于吊销
    const ttl = this.parseDuration(refreshExpiresIn);
    await this.cache.set(`refresh:${user.userId}:${jti}`, refreshToken, ttl);

    return {
      accessToken,
      refreshToken,
      expiresIn: this.parseDuration(accessExpiresIn),
    };
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const refreshSecret = this.config.get<string>('jwt.refreshSecret');
    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('刷新凭证已失效，请重新登录');
    }
    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('无效的刷新凭证');
    }
    const jti = String(payload.jti ?? '').replace(':refresh', '');
    const stored = await this.cache.get(`refresh:${payload.sub}:${jti}`);
    if (!stored || stored !== refreshToken) {
      throw new UnauthorizedException('刷新凭证已被吊销');
    }

    const user = await this.userService.findById(payload.sub);
    if (!user) throw new UnauthorizedException('用户不存在');
    const authUser = await this.userService.buildAuthUser(user);
    const tokens = await this.issueTokens(authUser);

    // 轮换：旧 refresh 失效
    await this.cache.del(`refresh:${payload.sub}:${jti}`);
    return tokens;
  }

  async logout(userId: string, jti?: string): Promise<void> {
    const keys = await this.cache.keys(`refresh:${userId}:*`);
    for (const key of keys) await this.cache.del(key);
  }

  private parseDuration(value: string): number {
    const match = /^(\d+)([smhd])$/.exec(value ?? '');
    if (!match) return 7200;
    const num = Number(match[1]);
    switch (match[2]) {
      case 's':
        return num;
      case 'm':
        return num * 60;
      case 'h':
        return num * 3600;
      case 'd':
        return num * 86400;
      default:
        return 7200;
    }
  }
}
