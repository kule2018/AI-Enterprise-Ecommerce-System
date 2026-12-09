import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { Org } from '../../database/entities/user.org.entity';

/** 数据权限主体（与 AuthUser 结构兼容，避免模块循环依赖） */
export interface DataScopeUser {
  userId: string;
  tenantId: string;
  orgId: string | null;
  dataScope: string;
}

/**
 * 数据权限服务（文档 4.2 数据权限 / 落地约束）。
 *
 * 权限粒度：
 * - ALL       全部数据（平台超级管理员）
 * - TENANT    本租户数据
 * - ORG       本组织数据
 * - ORG_CHILD 本组织及下级组织数据
 * - SELF      仅本人数据
 *
 * 用法：在 Service 的列表查询里对 QueryBuilder 追加过滤条件。
 */
@Injectable()
export class DataScopeService {
  constructor(
    @InjectRepository(Org) private readonly orgRepo: Repository<Org>,
  ) {}

  /** 解析可见组织 id 集合；返回 null 表示不需要组织维度过滤 */
  async resolveOrgIds(
    scope: string,
    orgId: string | null,
    tenantId?: string,
  ): Promise<string[] | null> {
    if (scope === 'ORG') {
      return orgId ? [orgId] : [];
    }
    if (scope !== 'ORG_CHILD') return null;
    if (!orgId) return [];

    const where: any = { status: 'ACTIVE' };
    if (tenantId) where.tenantId = tenantId;
    const all = await this.orgRepo.find({ where });

    // 逐层展开子孙组织
    const result = new Set<string>([orgId]);
    let frontier = [orgId];
    while (frontier.length) {
      const next: string[] = [];
      for (const parentId of frontier) {
        for (const org of all) {
          if (org.parentId === parentId && !result.has(org.id)) {
            result.add(org.id);
            next.push(org.id);
          }
        }
      }
      frontier = next;
    }
    return Array.from(result);
  }

  /**
   * 对查询构造器追加数据权限过滤。
   *
   * @param alias 实体别名，如 'o'
   * @param userColumn 归属人字段名；实体无该列时传 null 退化为按租户/组织过滤
   * @param orgColumn 归属组织字段名；实体无该列时传 null
   */
  async apply<T>(
    qb: SelectQueryBuilder<T>,
    alias: string,
    user: DataScopeUser,
    options: { userColumn?: string | null; orgColumn?: string | null } = {},
  ): Promise<void> {
    const userColumn = options.userColumn === undefined ? 'userId' : options.userColumn;
    const orgColumn = options.orgColumn === undefined ? 'orgId' : options.orgColumn;

    switch (user.dataScope) {
      case 'ALL':
        return;

      case 'TENANT':
        // 租户过滤已由各 Service 的 where('x.tenantId = :tenantId') 保证
        return;

      case 'ORG':
      case 'ORG_CHILD': {
        const orgIds = await this.resolveOrgIds(
          user.dataScope,
          user.orgId,
          user.tenantId,
        );
        if (!orgIds || !orgIds.length) {
          // 没有任何可见组织 -> 查不到数据
          qb.andWhere('1 = 0');
          return;
        }
        if (orgColumn) {
          qb.andWhere(`${alias}.${orgColumn} IN (:...__scopeOrgIds)`, {
            __scopeOrgIds: orgIds,
          });
          return;
        }
        // 实体无组织列时退化为仅本人
        if (userColumn) {
          qb.andWhere(`${alias}.${userColumn} = :__scopeUserId`, {
            __scopeUserId: user.userId,
          });
        }
        return;
      }

      case 'SELF':
      default: {
        if (userColumn) {
          qb.andWhere(`${alias}.${userColumn} = :__scopeUserId`, {
            __scopeUserId: user.userId,
          });
        }
        return;
      }
    }
  }
}
