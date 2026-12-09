import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 企业开票信息（文档 11.2：开票信息管理）。
 * 企业采购方可维护多套抬头，发票申请时选择其一。
 */
@Entity('b2b_invoice_profile')
export class InvoiceProfile extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  /** 发票抬头 */
  @Column({ type: 'varchar', length: 128 })
  title: string;

  /** 纳税人识别号 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  taxNo: string | null;

  /** 注册地址 */
  @Column({ type: 'varchar', length: 256, nullable: true })
  address: string | null;

  /** 注册电话 */
  @Column({ type: 'varchar', length: 32, nullable: true })
  phone: string | null;

  /** 开户银行 */
  @Column({ type: 'varchar', length: 128, nullable: true })
  bankName: string | null;

  /** 银行账号 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  bankAccount: string | null;

  /** 发票类型：VAT_SPECIAL / VAT_NORMAL / ELECTRONIC */
  @Column({ type: 'varchar', length: 24, default: 'VAT_NORMAL' })
  type: string;

  /** 是否默认抬头 */
  @Column({ type: 'boolean', default: false })
  isDefault: boolean;
}
