import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 仓库 / 履约节点 */
@Entity('inv_warehouse')
export class Warehouse extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  @Column({ type: 'varchar', length: 32 })
  code: string;

  /** 省份/城市/区县，用于履约路由 */
  @Column({ type: 'varchar', length: 32, nullable: true })
  province: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  city: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  district: string | null;

  @Column({ type: 'varchar', length: 256, nullable: true })
  address: string | null;

  @Column({ type: 'int', default: 0 })
  /** 配送时效（小时） */
  deliveryHours: number;

  @Column({ type: 'bigint', default: 0 })
  /** 配送成本（分） */
  deliveryCost: string;

  @Column({ type: 'int', default: 0 })
  /** 优先级，越小越优先 */
  priority: number;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
