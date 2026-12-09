import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { AfterSaleType } from '../../common/constants/enums';

/** 售后单 */
@Entity('aftersale_after_sale')
export class AfterSale extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  afterSaleNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 64 })
  orderItemId: string;

  @Column({ type: 'varchar', length: 16, default: AfterSaleType.REFUND_ONLY })
  type: AfterSaleType;

  @Column({ type: 'int', default: 1 })
  quantity: number;

  /** 申请退款金额（分） */
  @Column({ type: 'bigint', default: 0 })
  refundAmount: string;

  @Column({ type: 'varchar', length: 24, default: 'APPLIED' })
  status: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  reason: string | null;

  @Column({ type: 'text', nullable: true })
  evidence: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  auditorId: string | null;

  @Column({ type: 'datetime', nullable: true })
  auditedAt: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  auditRemark: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  refundId: string | null;
}
