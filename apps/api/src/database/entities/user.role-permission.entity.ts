import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 角色-权限关联 */
@Entity('iam_role_permission')
@Index(['roleId', 'permissionCode'], { unique: true })
export class RolePermission extends BaseEntity {
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  roleId: string;

  @Column({ type: 'varchar', length: 128 })
  permissionCode: string;
}
