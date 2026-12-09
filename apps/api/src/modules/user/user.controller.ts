import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentUser,
  Public,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { UserService, AuthUserInfo } from './user.service';
import { AuthService } from './auth.service';

export class LoginDto {
  tenantCode: string;
  username: string;
  password: string;
}

export class RefreshDto {
  refreshToken: string;
}

export class CreateUserDto {
  tenantId?: string;
  username: string;
  nickname: string;
  password: string;
  phone?: string;
  email?: string;
  orgId?: string;
  roleIds?: string[];
  userType?: string;
}

export class UpdateUserDto {
  nickname?: string;
  phone?: string;
  email?: string;
  orgId?: string;
  roleIds?: string[];
  status?: 'ACTIVE' | 'DISABLED' | 'LOCKED';
  password?: string;
  memberLevel?: number;
}
export class CreateRoleDto {
  tenantId?: string;
  code: string;
  name: string;
  dataScope?: string;
  remark?: string;
  permissionCodes?: string[];
}

export class SetRolePermissionsDto {
  permissionCodes: string[];
}

export class CreateOrgDto {
  tenantId?: string;
  name: string;
  parentId?: string;
  code?: string;
  type?: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
  ) {}

  @Public()
  @Post('login')
  async login(@Body() dto: LoginDto) {
    const user = await this.userService.login(
      dto.tenantCode,
      dto.username,
      dto.password,
    );
    const tokens = await this.authService.issueTokens(user);
    return { ...tokens, user };
  }

  @Public()
  @Post('refresh')
  async refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  async logout(@CurrentUser() user: AuthUser) {
    await this.authService.logout(user.userId);
    return { success: true };
  }

  @Get('profile')
  async profile(@CurrentUser() user: AuthUser): Promise<AuthUserInfo> {
    const entity = await this.userService.findById(user.userId);
    if (!entity) return null;
    return this.userService.buildAuthUser(entity);
  }
}

@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @RequirePermissions('user:list')
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('keyword') keyword?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
    @Query('status') status?: string,
    @Query('orgId') orgId?: string,
  ) {
    return this.userService.listUsers({
      tenantId: user.tenantId,
      keyword,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
      status,
      orgId,
    });
  }

  @RequirePermissions('user:create')
  @Post()
  async create(@Body() dto: CreateUserDto, @CurrentUser() user: AuthUser) {
    return this.userService.createUser({
      ...dto,
      tenantId: dto.tenantId ?? user.tenantId,
    });
  }

  @RequirePermissions('user:update')
  @Put(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.userService.updateUser(id, dto);
  }

  @RequirePermissions('user:delete')
  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.userService.removeUser(id);
    return { success: true };
  }
}

@Controller('roles')
export class RoleController {
  constructor(private readonly userService: UserService) {}

  @RequirePermissions('role:list')
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.userService.listRoles(user.tenantId);
  }

  @RequirePermissions('role:create')
  @Post()
  async create(@Body() dto: CreateRoleDto, @CurrentUser() user: AuthUser) {
    return this.userService.createRole({
      ...dto,
      tenantId: dto.tenantId ?? user.tenantId,
    });
  }

  @RequirePermissions('role:update')
  @Put(':id/permissions')
  async setPermissions(
    @Param('id') id: string,
    @Body() dto: SetRolePermissionsDto,
    @CurrentUser() user: AuthUser,
  ) {
    await this.userService.setRolePermissions(
      id,
      user.tenantId,
      dto.permissionCodes,
      user.userId,
    );
    return { success: true };
  }
}

@Controller('permissions')
export class PermissionController {
  constructor(private readonly userService: UserService) {}

  @RequirePermissions('permission:list')
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.userService.listPermissions(user.tenantId);
  }
}

@Controller('orgs')
export class OrgController {
  constructor(private readonly userService: UserService) {}

  @RequirePermissions('org:list')
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.userService.listOrgs(user.tenantId);
  }

  @RequirePermissions('org:create')
  @Post()
  async create(@Body() dto: CreateOrgDto, @CurrentUser() user: AuthUser) {
    return this.userService.createOrg({
      ...dto,
      tenantId: dto.tenantId ?? user.tenantId,
    });
  }
}

@Controller('tenants')
export class TenantController {
  constructor(private readonly userService: UserService) {}

  @Public()
  @Get('public')
  async publicList() {
    const tenants = await this.userService.listTenants();
    return tenants
      .filter((t) => t.status === 'ACTIVE')
      .map((t) => ({ code: t.code, name: t.name, businessModel: t.businessModel }));
  }

  @RequirePermissions('tenant:list')
  @Get()
  async list() {
    return this.userService.listTenants();
  }

  /** 当前租户经营模式与可用能力 */
  @Get('mine/model')
  async mineModel(@CurrentUser() user: AuthUser) {
    const tenant = await this.userService.getTenant(user.tenantId);
    const model = tenant.businessModel;
    return {
      tenantId: tenant.id,
      tenantName: tenant.name,
      businessModel: model,
      capabilities: {
        b2c: ['B2C', 'B2B2C', 'S2B2C'].includes(model),
        b2b: ['B2B', 'B2B2C', 'S2B2C'].includes(model),
        merchant: ['B2B2C', 'S2B2C'].includes(model),
        supplier: model === 'S2B2C',
      },
    };
  }

  /** 切换经营模式（平台运营） */
  @Put('mine/model')
  async switchModel(
    @Body() dto: { businessModel: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.userService.switchBusinessModel(
      user.tenantId,
      dto.businessModel,
    );
  }
}

@Controller('api-keys')
export class ApiKeyController {
  constructor(private readonly userService: UserService) {}

  @RequirePermissions('apikey:list')
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.userService.listApiKeys(user.tenantId);
  }

  @RequirePermissions('apikey:create')
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: any) {
    return this.userService.createApiKey(user.tenantId, dto);
  }

  @RequirePermissions('apikey:revoke')
  @Delete(':id')
  async revoke(@Param('id') id: string) {
    await this.userService.revokeApiKey(id);
    return { success: true };
  }
}
