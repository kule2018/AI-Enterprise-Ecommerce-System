import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 账期应收台账（文档 11.2 / 7.2）。
 * 企业采购使用账期支付时生成一条应收记录，到期由结算/对账核销。
 */
@Entity('billing_receivable')
export class Receivable extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  receivableNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Index()
  @Column({ type: 'varchar', length: 64, nullable: true })
  paymentId: string | null;

  /** 应收金额（分） */
  @Column({ type: 'bigint', default: 0 })
  amount: string;

  /** 账期天数 */
  @Column({ type: 'int', default: 30 })
  periodDays: number;

  /** 到期日 */
  @Column({ type: 'datetime' })
  dueDate: Date;

  /** PENDING / SETTLED / OVERDUE / CANCELLED */
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  status: string;

  @Column({ type: 'datetime', nullable: true })
  settledAt: Date | null;

  @Column({ type: 'text', nullable: true })
  remark: string | null;
}
