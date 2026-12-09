import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 权限：菜单/接口/数据三类。
 * type: MENU / API / ACTION
 */
@Entity('iam_permission')
export class Permission extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** 权限编码，如 product:create / order:audit */
  @Column({ type: 'varchar', length: 128 })
  code: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  @Column({ type: 'varchar', length: 16, default: 'API' })
  type: string;

  /** 菜单类权限的路由/组件标识 */
  @Column({ type: 'varchar', length: 128, nullable: true })
  route: string | null;

  /** 菜单父级 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  parentCode: string | null;

  @Column({ type: 'int', default: 0 })
  sort: number;

  @Column({ type: 'boolean', default: false })
  hidden: boolean;
}
