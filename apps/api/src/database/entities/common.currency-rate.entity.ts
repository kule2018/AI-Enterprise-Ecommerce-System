import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 汇率表（文档 27.2）。
 *
 * 汇率带生效时间与来源，金额换算记录使用的汇率快照，保证历史可复现。
 * rate 为定点数（字符串存储，避免浮点误差），方向：1 baseCurrency = rate quoteCurrency。
 */
@Entity('common_currency_rate')
export class CurrencyRate extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** 基准币种，如 CNY */
  @Index()
  @Column({ type: 'varchar', length: 8 })
  baseCurrency: string;

  /** 目标币种，如 USD */
  @Index()
  @Column({ type: 'varchar', length: 8 })
  quoteCurrency: string;

  /** 汇率（定点数字符串，最多 8 位小数） */
  @Column({ type: 'varchar', length: 32 })
  rate: string;

  /** 生效时间 */
  @Index()
  @Column({ type: 'datetime' })
  effectiveAt: Date;

  /** 失效时间（可空表示长期有效） */
  @Column({ type: 'datetime', nullable: true })
  expiresAt: Date | null;

  /** 来源：MANUAL / OPEN_API / SCHEDULER */
  @Column({ type: 'varchar', length: 16, default: 'MANUAL' })
  source: string;

  /** ACTIVE / DISABLED */
  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
