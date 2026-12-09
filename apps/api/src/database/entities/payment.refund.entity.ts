import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { RefundStatus } from '../../common/constants/enums';

/** 退款单 */
@Entity('pay_refund')
export class Refund extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  refundNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  paymentId: string;

  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Column({ type: 'varchar', length: 64 })
  userId: string;

  /** 退款金额（分） */
  @Column({ type: 'bigint', default: 0 })
  amount: string;

  @Column({ type: 'varchar', length: 16, default: RefundStatus.APPLIED })
  status: RefundStatus;

  @Column({ type: 'varchar', length: 64, nullable: true })
  channelRefundNo: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  reason: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  auditorId: string | null;

  @Column({ type: 'datetime', nullable: true })
  auditedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  succeededAt: Date | null;

  @Column({ type: 'text', nullable: true })
  detail: string | null;
}
