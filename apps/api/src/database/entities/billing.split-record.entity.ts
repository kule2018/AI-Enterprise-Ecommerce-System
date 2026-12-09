import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 分账记录（文档 28.3）。
 *
 * 幂等键 = 订单号 + 分账规则版本，重复创建直接返回既有记录。
 * 规则变更不影响已分账记录：记录固化为创建时的 ruleId + ruleVersion。
 */
@Entity('billing_split_record')
@Index(['tenantId', 'orderId', 'ruleVersion'], { unique: true })
export class SplitRecord extends BaseEntity {
  @Column({ type: 'varchar', length: 64 })
  splitNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Column({ type: 'varchar', length: 64 })
  orderNo: string;

  /** 分账基数：订单实付金额（分） */
  @Column({ type: 'bigint' })
  payAmount: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ruleId: string | null;

  @Column({ type: 'int', default: 1 })
  ruleVersion: number;

  /** 层级：PLATFORM / L1 / L2 / CHANNEL */
  @Index()
  @Column({ type: 'varchar', length: 16 })
  level: string;

  @Column({ type: 'varchar', length: 16 })
  receiverType: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  receiverId: string | null;

  /** 分账金额（分） */
  @Column({ type: 'bigint' })
  amount: string;

  /** 适用比例，基点整数 */
  @Column({ type: 'int', default: 0 })
  ratio: number;

  /** PENDING / CONFIRMED */
  @Index()
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  status: string;

  @Column({ type: 'datetime', nullable: true })
  confirmAt: Date | null;

  @Column({ type: 'varchar', length: 128 })
  idempotencyKey: string;

  /** JSON：尾差归集、不足分摊、差额说明 */
  @Column({ type: 'text', nullable: true })
  detail: string | null;
}
