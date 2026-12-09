import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 对账单（文档 11.6：订单-支付-退款-结算多方对账） */
@Entity('billing_reconciliation')
export class Reconciliation extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  reconNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'datetime' })
  periodStart: Date;

  @Column({ type: 'datetime' })
  periodEnd: Date;

  /** 订单笔数 / 支付笔数 / 退款笔数 */
  @Column({ type: 'int', default: 0 })
  orderCount: number;

  @Column({ type: 'int', default: 0 })
  paymentCount: number;

  @Column({ type: 'int', default: 0 })
  refundCount: number;

  @Column({ type: 'bigint', default: 0 })
  orderAmount: string;

  @Column({ type: 'bigint', default: 0 })
  paymentAmount: string;

  @Column({ type: 'bigint', default: 0 })
  refundAmount: string;

  /** 差异金额（分），正数表示支付多于订单 */
  @Column({ type: 'bigint', default: 0 })
  diffAmount: string;

  /** BALANCED / UNBALANCED / FIXED */
  @Column({ type: 'varchar', length: 16, default: 'BALANCED' })
  status: string;

  /** 差异明细 JSON */
  @Column({ type: 'text', nullable: true })
  diffDetail: string | null;

  @Column({ type: 'datetime', nullable: true })
  checkedAt: Date | null;
}
