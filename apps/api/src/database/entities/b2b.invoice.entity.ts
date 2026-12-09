import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 发票申请（文档 11.2：合同数字化、发票申请、开票信息管理） */
@Entity('b2b_invoice')
export class Invoice extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  invoiceNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  userId: string;

  /** 发票类型：VAT_SPECIAL / VAT_NORMAL / ELECTRONIC */
  @Column({ type: 'varchar', length: 24, default: 'VAT_NORMAL' })
  type: string;

  @Column({ type: 'varchar', length: 128 })
  title: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  taxNo: string | null;

  @Column({ type: 'bigint', default: 0 })
  amount: string;

  @Column({ type: 'bigint', default: 0 })
  taxAmount: string;

  /** APPLIED / ISSUED / SENT / VOID */
  @Column({ type: 'varchar', length: 16, default: 'APPLIED' })
  status: string;

  @Column({ type: 'varchar', length: 256, nullable: true })
  email: string | null;

  @Column({ type: 'text', nullable: true })
  orderIds: string | null;

  @Column({ type: 'datetime', nullable: true })
  issuedAt: Date | null;
}
