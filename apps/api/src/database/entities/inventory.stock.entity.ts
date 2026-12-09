import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 库存（按 SKU + 仓库） */
@Entity('inv_stock')
@Index(['skuId', 'warehouseId'], { unique: true })
export class Stock extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  skuId: string;

  @Column({ type: 'varchar', length: 64 })
  warehouseId: string;

  /** 可用库存 */
  @Column({ type: 'int', default: 0 })
  available: number;

  /** 已预占（下单未支付） */
  @Column({ type: 'int', default: 0 })
  reserved: number;

  /** 已售出 */
  @Column({ type: 'int', default: 0 })
  sold: number;

  /** 安全库存 */
  @Column({ type: 'int', default: 0 })
  safetyStock: number;

  @Column({ type: 'int', default: 0 })
  versionNo: number;
}
