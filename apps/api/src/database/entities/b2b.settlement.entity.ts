import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 供应商结算单（文档 11.6） */
@Entity('b2b_settlement')
export class Settlement extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  settlementNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  merchantId: string | null;

  /** 结算周期起止 */
  @Column({ type: 'datetime' })
  periodStart: Date;

  @Column({ type: 'datetime' })
  periodEnd: Date;

  /** 订单总额（分） */
  @Column({ type: 'bigint', default: 0 })
  orderAmount: string;

  /** 退款冲减（分） */
  @Column({ type: 'bigint', default: 0 })
  refundAmount: string;

  /** 平台佣金（分） */
  @Column({ type: 'bigint', default: 0 })
  commissionAmount: string;

  /** 应结金额（分） */
  @Column({ type: 'bigint', default: 0 })
  settleAmount: string;

  /** PENDING / CONFIRMED / PAID */
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  status: string;

  @Column({ type: 'datetime', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'text', nullable: true })
  detail: string | null;
}
