import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 库存预占记录（两阶段预占-实扣） */
@Entity('inv_stock_lock')
export class StockLock extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  skuId: string;

  @Column({ type: 'varchar', length: 64 })
  warehouseId: string;

  @Column({ type: 'int' })
  quantity: number;

  /** LOCKED / CONFIRMED(转实扣) / RELEASED(回补) */
  @Column({ type: 'varchar', length: 16, default: 'LOCKED' })
  status: string;

  @Column({ type: 'datetime', nullable: true })
  expireAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  confirmedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  releasedAt: Date | null;
}
