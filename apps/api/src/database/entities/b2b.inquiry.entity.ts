import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 询报价单（文档 11.2：询价 -> 报价 -> 比价 -> 转订单） */
@Entity('b2b_inquiry')
export class Inquiry extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  inquiryNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  buyerId: string;

  @Column({ type: 'varchar', length: 128 })
  title: string;

  /** DRAFT / QUOTED / ORDERED / CANCELLED */
  @Column({ type: 'varchar', length: 16, default: 'DRAFT' })
  status: string;

  @Column({ type: 'text', nullable: true })
  items: string | null;

  @Column({ type: 'bigint', default: 0 })
  quotedAmount: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  orderId: string | null;

  @Column({ type: 'datetime', nullable: true })
  expireAt: Date | null;

  @Column({ type: 'text', nullable: true })
  remark: string | null;
}
