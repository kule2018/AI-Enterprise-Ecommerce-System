import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { PaymentChannelType, PaymentStatus } from '../../common/constants/enums';

/** 支付单 */
@Entity('pay_payment')
export class Payment extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  paymentNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 16, default: PaymentChannelType.MOCK })
  channel: PaymentChannelType;

  @Column({ type: 'bigint', default: 0 })
  amount: string;

  @Column({ type: 'bigint', default: 0 })
  refundedAmount: string;

  @Column({ type: 'varchar', length: 16, default: PaymentStatus.PENDING })
  status: PaymentStatus;

  /** 第三方渠道交易号 */
  @Column({ type: 'varchar', length: 128, nullable: true })
  channelTradeNo: string | null;

  /** 渠道返回的支付凭证（JSON） */
  @Column({ type: 'text', nullable: true })
  payload: string | null;

  @Column({ type: 'datetime', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  expireAt: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  idempotencyKey: string | null;

  @Column({ type: 'text', nullable: true })
  remark: string | null;
}
