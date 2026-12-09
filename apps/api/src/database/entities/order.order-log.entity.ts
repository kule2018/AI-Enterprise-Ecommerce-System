import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 订单状态流转流水（状态机驱动，每次流转记录） */
@Entity('order_order_log')
export class OrderLog extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  fromStatus: string | null;

  @Column({ type: 'varchar', length: 32 })
  toStatus: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  operatorId: string | null;

  @Column({ type: 'varchar', length: 32, default: 'SYSTEM' })
  operatorType: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  reason: string | null;

  @Column({ type: 'text', nullable: true })
  detail: string | null;
}
