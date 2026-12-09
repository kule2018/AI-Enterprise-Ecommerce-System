import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 支付/退款流水（对账用） */
@Entity('pay_transaction_log')
export class PaymentLog extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  paymentId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  refundId: string | null;

  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  /** 流水类型：PAY / REFUND / REFUND_RECEIVED */
  @Column({ type: 'varchar', length: 32 })
  type: string;

  /** 变动金额（分），退款为负 */
  @Column({ type: 'bigint', default: 0 })
  amount: string;

  /** 账户余额（分） */
  @Column({ type: 'bigint', default: 0 })
  balance: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  direction: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  channelTradeNo: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  remark: string | null;
}
