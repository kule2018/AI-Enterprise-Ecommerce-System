import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Like } from 'typeorm';
import { User } from '../../database/entities/user.user.entity';
import { Role } from '../../database/entities/user.role.entity';
import { Permission } from '../../database/entities/user.permission.entity';
import { RolePermission } from '../../database/entities/user.role-permission.entity';
import { Org } from '../../database/entities/user.org.entity';
import { Tenant } from '../../database/entities/user.tenant.entity';
import { ApiKey } from '../../database/entities/user.api-key.entity';
import { UserStatus, BusinessModel } from '../../common/constants/enums';
import {
  generateApiKey,
  generateApiSecret,
  hashPassword,
  verifyPassword,
} from '../../common/utils/crypto';
import { CacheStore } from '../../common/modules/cache/cache.interface';
import { EventBus } from '../../common/modules/mq/event-bus';

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: AuthUserInfo;
  expiresIn: number;
}

export interface AuthUserInfo {
  userId: string;
  username: string;
  nickname: string;
  tenantId: string;
  tenantName: string;
  orgId: string | null;
  orgName: string | null;
  userType: string;
  roles: string[];
  permissions: string[];
  dataScope: string;
}

const LOGIN_FAIL_LIMIT = 5;
const LOCK_MINUTES = 15;

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepo: Repository<Permission>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepo: Repository<RolePermission>,
    @InjectRepository(Org) private readonly orgRepo: Repository<Org>,
    @InjectRepository(Tenant) private readonly tenantRepo: Repository<Tenant>,
    @InjectRepository(ApiKey) private readonly apiKeyRepo: Repository<ApiKey>,
    private readonly cache: CacheStore,
    private readonly eventBus: EventBus,
  ) {}

  // ---------------------------------------------------------------- 登录

  async login(
    tenantCode: string,
    username: string,
    password: string,
    ip?: string,
  ): Promise<AuthUserInfo> {
    const tenant = await this.tenantRepo.findOne({ where: { code: tenantCode } });
    if (!tenant) {
      throw new UnauthorizedException('租户不存在或账号密码错误');
    }

    // 登录限流（文档 4.1）
    const limitKey = `login:limit:${tenantCode}:${username}:${ip ?? 'unknown'}`;
    const attempts = Number((await this.cache.get(limitKey)) ?? 0);
    if (attempts >= LOGIN_FAIL_LIMIT) {
      throw new UnauthorizedException('登录失败次数过多，请稍后再试');
    }

    const user = await this.userRepo.findOne({
      where: { tenantId: tenant.id, username },
    });
    if (!user) {
      await this.cache.incrBy(limitKey, 1);
      await this.cache.expire(limitKey, 60 * LOCK_MINUTES);
      throw new UnauthorizedException('账号或密码错误');
    }

    if (user.status === UserStatus.DISABLED) {
      throw new UnauthorizedException('账号已被禁用');
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new UnauthorizedException('账号已被锁定，请稍后再试');
    }
    if (!verifyPassword(password, user.password)) {
      user.loginFailCount += 1;
      if (user.loginFailCount >= LOGIN_FAIL_LIMIT) {
        user.lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
        user.loginFailCount = 0;
      }
      await this.userRepo.save(user);
      await this.cache.incrBy(limitKey, 1);
      await this.cache.expire(limitKey, 60 * LOCK_MINUTES);
      throw new UnauthorizedException('账号或密码错误');
    }

    await this.cache.del(limitKey);
    user.loginFailCount = 0;
    user.lockedUntil = null;
    user.lastLoginAt = new Date();
    await this.userRepo.save(user);

    return this.buildAuthUser(user, tenant);
  }

  async buildAuthUser(user: User, tenant?: Tenant): Promise<AuthUserInfo> {
    const t = tenant ?? (await this.tenantRepo.findOne({ where: { id: user.tenantId } }));
    const roleIds = this.parseRoleIds(user.roleIds);
    let roles: string[] = [];
    let permissions: string[] = [];
    let dataScope = 'SELF';

    if (roleIds.length > 0) {
      const roleList = await this.roleRepo.find({
        where: { id: In(roleIds), status: 'ACTIVE' },
      });
      roles = roleList.map((r) => r.code);
      const scopes = roleList.map((r) => r.dataScope);
      dataScope = this.mergeDataScope(scopes);

      const rolePerms = await this.rolePermissionRepo.find({
        where: { roleId: In(roleIds) },
      });
      const codes = Array.from(new Set(rolePerms.map((rp) => rp.permissionCode)));
      if (codes.length > 0) {
        const perms = await this.permissionRepo.find({
          where: { code: In(codes) },
        });
        permissions = perms.map((p) => p.code);
      }
    }

    const org = user.orgId
      ? await this.orgRepo.findOne({ where: { id: user.orgId } })
      : null;

    return {
      userId: user.id,
      username: user.username,
      nickname: user.nickname,
      tenantId: user.tenantId,
      tenantName: t?.name ?? '',
      orgId: user.orgId,
      orgName: org?.name ?? null,
      userType: user.userType,
      roles,
      permissions,
      dataScope,
    };
  }

  /** 数据权限范围合并：取最宽（ALL > TENANT > ORG_CHILD > ORG > SELF） */
  private mergeDataScope(scopes: string[]): string {
    const order = ['SELF', 'ORG', 'ORG_CHILD', 'TENANT', 'ALL'];
    let best = 'SELF';
    for (const s of scopes) {
      const idx = order.indexOf(s);
      if (idx > order.indexOf(best)) best = s;
    }
    return best;
  }

  private parseRoleIds(raw: string): string[] {
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  async isActive(userId: string): Promise<boolean> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) return false;
    if (user.status === UserStatus.DISABLED) return false;
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) return false;
    return true;
  }

  async findById(userId: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { id: userId } });
  }

  async findByUsername(tenantId: string, username: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { tenantId, username } });
  }

  // ------------------------------------------------------------ 用户管理

  async createUser(dto: {
    tenantId: string;
    username: string;
    nickname: string;
    password: string;
    phone?: string;
    email?: string;
    orgId?: string;
    roleIds?: string[];
    userType?: string;
  }): Promise<User> {
    const exists = await this.userRepo.findOne({
      where: { tenantId: dto.tenantId, username: dto.username },
    });
    if (exists) {
      throw new BadRequestException(`用户名已存在: ${dto.username}`);
    }
    const user = this.userRepo.create({
      tenantId: dto.tenantId,
      username: dto.username,
      nickname: dto.nickname,
      password: hashPassword(dto.password),
      phone: dto.phone ?? null,
      email: dto.email ?? null,
      orgId: dto.orgId ?? null,
      roleIds: JSON.stringify(dto.roleIds ?? []),
      userType: dto.userType ?? 'CONSUMER',
      status: UserStatus.ACTIVE,
    });
    const saved = await this.userRepo.save(user);
    await this.eventBus.publish({
      type: 'user.created',
      topic: 'ecommerce.user.events',
      aggregateId: saved.id,
      payload: {
        tenantId: dto.tenantId,
        userId: saved.id,
        username: saved.username,
        userType: saved.userType,
      },
    });
    return saved;
  }

  async updateUser(
    id: string,
    dto: Partial<{
      nickname: string;
      phone: string;
      email: string;
      orgId: string;
      roleIds: string[];
      status: 'ACTIVE' | 'DISABLED' | 'LOCKED';
      password: string;
      memberLevel: number;
    }>,
  ): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    if (dto.nickname !== undefined) user.nickname = dto.nickname;
    if (dto.phone !== undefined) user.phone = dto.phone;
    if (dto.email !== undefined) user.email = dto.email;
    if (dto.orgId !== undefined) user.orgId = dto.orgId;
    if (dto.roleIds !== undefined) user.roleIds = JSON.stringify(dto.roleIds);
    if (dto.status !== undefined) user.status = dto.status as UserStatus;
    if (dto.memberLevel !== undefined) user.memberLevel = dto.memberLevel;
    if (dto.password) user.password = hashPassword(dto.password);
    const saved = await this.userRepo.save(user);
    await this.eventBus.publish({
      type: 'user.updated',
      topic: 'ecommerce.user.events',
      aggregateId: saved.id,
      payload: {
        tenantId: saved.tenantId,
        userId: saved.id,
        username: saved.username,
        detail: { fields: Object.keys(dto) },
      },
    });
    return saved;
  }

  async listUsers(params: {
    tenantId: string;
    keyword?: string;
    page?: number;
    pageSize?: number;
    status?: string;
    orgId?: string;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 200);
    const qb = this.userRepo
      .createQueryBuilder('u')
      .where('u.tenantId = :tenantId', { tenantId: params.tenantId });

    if (params.keyword) {
      qb.andWhere('(u.username LIKE :kw OR u.nickname LIKE :kw OR u.phone LIKE :kw)', {
        kw: `%${params.keyword}%`,
      });
    }
    if (params.status) qb.andWhere('u.status = :status', { status: params.status });
    if (params.orgId) qb.andWhere('u.orgId = :orgId', { orgId: params.orgId });

    const [list, total] = await qb
      .orderBy('u.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    const safe = list.map((u) => ({
      id: u.id,
      username: u.username,
      nickname: u.nickname,
      phone: u.phone,
      email: u.email,
      orgId: u.orgId,
      userType: u.userType,
      status: u.status,
      roleIds: this.parseRoleIds(u.roleIds),
      memberLevel: u.memberLevel,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
    }));
    return { list: safe, total };
  }

  async removeUser(id: string): Promise<void> {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    await this.userRepo.remove(user);
  }

  // ------------------------------------------------------------ 角色权限

  async listRoles(tenantId: string): Promise<Role[]> {
    return this.roleRepo.find({
      where: { tenantId },
      order: { createdAt: 'ASC' },
    });
  }

  async createRole(dto: {
    tenantId: string;
    code: string;
    name: string;
    dataScope?: string;
    remark?: string;
    permissionCodes?: string[];
  }): Promise<Role> {
    const exists = await this.roleRepo.findOne({
      where: { tenantId: dto.tenantId, code: dto.code },
    });
    if (exists) throw new BadRequestException(`角色编码已存在: ${dto.code}`);
    const role = await this.roleRepo.save(
      this.roleRepo.create({
        tenantId: dto.tenantId,
        code: dto.code,
        name: dto.name,
        dataScope: dto.dataScope ?? 'SELF',
        remark: dto.remark ?? null,
        builtin: false,
        status: 'ACTIVE',
      }),
    );
    if (dto.permissionCodes?.length) {
      await this.setRolePermissions(role.id, dto.tenantId, dto.permissionCodes);
    }
    return role;
  }

  async setRolePermissions(
    roleId: string,
    tenantId: string,
    permissionCodes: string[],
    operatorId?: string,
  ): Promise<void> {
    await this.rolePermissionRepo.delete({ roleId });
    const rows = permissionCodes.map((code) =>
      this.rolePermissionRepo.create({ tenantId, roleId, permissionCode: code }),
    );
    if (rows.length) await this.rolePermissionRepo.save(rows);

    // 权限变更可追溯（落地约束 #8）
    const role = await this.roleRepo.findOne({ where: { id: roleId } });
    await this.eventBus.publish({
      type: 'user.role_permissions.changed',
      topic: 'ecommerce.rbac.events',
      aggregateId: roleId,
      payload: {
        tenantId,
        roleId,
        roleName: role?.name ?? null,
        permissionCodes,
        operatorId: operatorId ?? null,
      },
    });
  }

  async listPermissions(tenantId: string): Promise<Permission[]> {
    return this.permissionRepo.find({
      where: { tenantId },
      order: { sort: 'ASC', code: 'ASC' },
    });
  }

  // ------------------------------------------------------------ 组织架构

  async listOrgs(tenantId: string): Promise<Org[]> {
    return this.orgRepo.find({
      where: { tenantId },
      order: { level: 'ASC', sort: 'ASC' },
    });
  }

  async createOrg(dto: {
    tenantId: string;
    name: string;
    parentId?: string;
    code?: string;
    type?: string;
  }): Promise<Org> {
    let level = 1;
    if (dto.parentId) {
      const parent = await this.orgRepo.findOne({ where: { id: dto.parentId } });
      if (!parent) throw new NotFoundException('上级组织不存在');
      level = parent.level + 1;
    }
    return this.orgRepo.save(
      this.orgRepo.create({
        tenantId: dto.tenantId,
        name: dto.name,
        parentId: dto.parentId ?? null,
        code: dto.code ?? null,
        level,
        type: dto.type ?? 'ORG',
        status: 'ACTIVE',
      }),
    );
  }

  // -------------------------------------------------------------- 租户

  async listTenants(): Promise<Tenant[]> {
    return this.tenantRepo.find({ order: { createdAt: 'ASC' } });
  }

  async getTenant(id: string): Promise<Tenant> {
    const tenant = await this.tenantRepo.findOne({ where: { id } });
    if (!tenant) throw new NotFoundException('租户不存在');
    return tenant;
  }

  /**
   * 切换租户经营模式（文档 11.7：多经营模式开关）。
   * 切换后前端菜单与交易能力按新模式生效。
   */
  async switchBusinessModel(
    tenantId: string,
    model: string,
  ): Promise<{ id: string; code: string; businessModel: string }> {
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('租户不存在');
    const allowed = ['B2C', 'B2B', 'B2B2C', 'S2B2C'];
    if (!allowed.includes(model)) {
      throw new BadRequestException(`不支持的经营模式: ${model}`);
    }
    const previousModel = tenant.businessModel;
    tenant.businessModel = model as BusinessModel;
    const saved = await this.tenantRepo.save(tenant);
    await this.cache.del('catalog:default-tenant');
    await this.eventBus.publish({
      type: 'tenant.business_model.changed',
      topic: 'ecommerce.tenant.events',
      aggregateId: tenant.id,
      payload: {
        tenantId: tenant.id,
        tenantCode: tenant.code,
        previousModel,
        businessModel: model,
      },
    });
    return {
      id: saved.id,
      code: saved.code,
      businessModel: saved.businessModel,
    };
  }

  // ------------------------------------------------------------ API Key

  async listApiKeys(tenantId: string): Promise<any[]> {
    const keys = await this.apiKeyRepo.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
    return keys.map((k) => ({
      id: k.id,
      name: k.name,
      key: k.key,
      scopes: k.scopes ? k.scopes.split(',').filter(Boolean) : [],
      rateLimit: k.rateLimit,
      enabled: k.enabled,
      expiresAt: k.expiresAt,
      lastUsedAt: k.lastUsedAt,
      createdAt: k.createdAt,
    }));
  }

  async createApiKey(
    tenantId: string,
    dto: {
      name?: string;
      scopes?: string[] | string;
      rateLimit?: number;
      expiresAt?: string | Date | null;
      ownerId?: string | null;
    },
  ): Promise<any> {
    const scopes = Array.isArray(dto.scopes)
      ? dto.scopes.join(',')
      : dto.scopes ?? '';
    const entity = this.apiKeyRepo.create({
      tenantId,
      key: generateApiKey(),
      secret: generateApiSecret(),
      name: dto.name?.trim() || 'API Key',
      ownerId: dto.ownerId ?? null,
      scopes,
      rateLimit: Number(dto.rateLimit) > 0 ? Number(dto.rateLimit) : 600,
      expiresAt: dto.expiresAt
        ? dto.expiresAt instanceof Date
          ? dto.expiresAt
          : new Date(String(dto.expiresAt))
        : null,
      enabled: true,
      lastUsedAt: null,
    });
    const saved = await this.apiKeyRepo.save(entity);
    return {
      id: saved.id,
      name: saved.name,
      key: saved.key,
      secret: saved.secret,
      scopes: scopes ? scopes.split(',').filter(Boolean) : [],
      rateLimit: saved.rateLimit,
      enabled: saved.enabled,
      expiresAt: saved.expiresAt,
    };
  }

  async revokeApiKey(id: string): Promise<void> {
    await this.apiKeyRepo.update({ id }, { enabled: false });
  }

  async markApiKeyUsed(id: string): Promise<void> {
    await this.apiKeyRepo.update({ id }, { lastUsedAt: new Date() });
  }

  async findApiKey(key: string): Promise<ApiKey | null> {
    return this.apiKeyRepo.findOne({ where: { key } });
  }
}
