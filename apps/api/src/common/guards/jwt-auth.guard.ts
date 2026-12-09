import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { UserService } from '../../modules/user/user.service';
import { ApiKeyAuthService } from './api-key-auth.service';

export interface AuthUser {
  userId: string;
  username: string;
  tenantId: string;
  orgId: string | null;
  userType: string;
  roles: string[];
  permissions: string[];
  dataScope: string;
  jti: string;
}

/**
 * JWT 认证守卫：网关统一校验（文档 4.1）。
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly userService: UserService,
    private readonly apiKeyAuth: ApiKeyAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();

    // 开放平台请求：API Key + Secret 签名鉴权
    if (req.headers?.['x-api-key']) {
      const result = await this.apiKeyAuth.verify(req);
      req.user = result.user;
      req.apiKey = {
        id: result.keyId,
        scopes: result.scopes,
        rateLimit: result.rateLimit,
      };
      return true;
    }

    const token = this.extractToken(req);
    if (!token) {
      throw new UnauthorizedException('未提供认证凭证');
    }

    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(token, {
        secret: this.jwtService['options']?.secret ?? undefined,
      });
    } catch {
      throw new UnauthorizedException('登录状态已失效，请重新登录');
    }

    const auth: AuthUser = {
      userId: payload.sub,
      username: payload.username,
      tenantId: payload.tenantId,
      orgId: payload.orgId ?? null,
      userType: payload.userType,
      roles: payload.roles ?? [],
      permissions: payload.permissions ?? [],
      dataScope: payload.dataScope ?? 'SELF',
      jti: payload.jti,
    };

    // 二次校验账号状态，防止已禁用账号继续使用旧 token
    const active = await this.userService.isActive(auth.userId);
    if (!active) {
      throw new UnauthorizedException('账号已被禁用或锁定');
    }

    req.user = auth;
    return true;
  }

  private extractToken(req: any): string | null {
    const header: string = req.headers?.authorization ?? '';
    if (header.startsWith('Bearer ')) return header.slice(7).trim();
    return null;
  }
}
