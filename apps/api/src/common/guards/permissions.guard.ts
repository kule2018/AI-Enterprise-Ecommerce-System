import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from '../decorators/public.decorator';

/**
 * 权限守卫：功能权限校验（RBAC）。
 * 数据权限在 Service 层根据 dataScope 追加过滤条件。
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest();
    const perms: string[] = req?.user?.permissions ?? [];
    const owned = perms.includes('*');
    const ok = owned || required.some((p) => perms.includes(p));
    if (!ok) {
      throw new ForbiddenException(
        `权限不足，缺少权限: ${required.join(', ')}`,
      );
    }
    return true;
  }
}

export { UnauthorizedException };
