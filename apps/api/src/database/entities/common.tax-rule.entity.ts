import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 跨境税费规则（文档 27.3）。
 *
 * 起征额与税率可配置，税费计入订单金额并单独列示。
 * taxType：DUTY（关税）/ VAT（增值税）/ HANDLING（处理费）。
 */
@Entity('common_tax_rule')
export class TaxRule extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 32 })
  taxType: string;

  /** 适用国家/地区（逗号分隔，* 表示全部） */
  @Column({ type: 'varchar', length: 255, default: '*' })
  regions: string;

  /** 起征额（分），低于此值不征税 */
  @Column({ type: 'bigint', default: 0 })
  thresholdAmount: string;

  /** 税率（基点，1000 = 10%） */
  @Column({ type: 'int', default: 0 })
  rate: number;

  /** 固定附加（分） */
  @Column({ type: 'bigint', default: 0 })
  fixedAmount: string;

  /** 币种 */
  @Column({ type: 'varchar', length: 8, default: 'CNY' })
  currency: string;

  /** ACTIVE / DISABLED */
  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
