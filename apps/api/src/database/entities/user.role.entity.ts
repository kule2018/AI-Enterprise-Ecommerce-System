import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 角色：RBAC 中间层。
 * dataScope 语义：ALL / TENANT / ORG / ORG_CHILD / SELF
 */
@Entity('iam_role')
export class Role extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  code: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  /** 内置角色不可删除 */
  @Column({ type: 'boolean', default: false })
  builtin: boolean;

  /** 数据权限范围 */
  @Column({ type: 'varchar', length: 16, default: 'SELF' })
  dataScope: string;

  @Column({ type: 'text', nullable: true })
  remark: string | null;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
