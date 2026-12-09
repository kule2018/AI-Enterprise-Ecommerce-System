import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const PERMISSIONS_KEY = 'permissions';
export const ROLES_KEY = 'roles';

/** 标记接口无需认证 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** 标记所需功能权限 */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/** 标记所需角色 */
export const RequireRoles = (...roles: string[]) =>
  SetMetadata(ROLES_KEY, roles);

/** 注入当前登录用户 */
export const CurrentUser = createParamDecorator(
  (data: string | undefined, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest();
    const user = req?.user;
    if (!user) return undefined;
    return data ? user[data] : user;
  },
);

/** 注入租户 id */
export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest()?.user?.tenantId,
);
