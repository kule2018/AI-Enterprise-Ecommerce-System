import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 报价单（商家对询价单的报价） */
@Entity('b2b_quotation')
export class Quotation extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  inquiryId: string;

  @Column({ type: 'varchar', length: 64 })
  merchantId: string;

  @Column({ type: 'bigint', default: 0 })
  amount: string;

  /** 报价明细 JSON：[{skuId,name,quantity,unitPrice}] */
  @Column({ type: 'text', nullable: true })
  items: string | null;

  @Column({ type: 'datetime', nullable: true })
  validUntil: Date | null;

  @Column({ type: 'text', nullable: true })
  remark: string | null;
}
