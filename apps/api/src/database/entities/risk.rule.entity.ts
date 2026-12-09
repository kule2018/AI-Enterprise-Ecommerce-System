import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 风控规则（限额、频次等，文档 11.4） */
@Entity('risk_rule')
export class RiskRule extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  /** LIMIT / FREQUENCY / AMOUNT / DEVICE / AI_MODEL */
  @Column({ type: 'varchar', length: 24 })
  type: string;

  /** 规则参数 JSON：{"maxAmount":100000,"window":60,"maxCount":5} */
  @Column({ type: 'text', nullable: true })
  config: string | null;

  /** 命中后的动作：BLOCK / REVIEW / ALLOW */
  @Column({ type: 'varchar', length: 16, default: 'BLOCK' })
  action: string;

  /** 规则权重，用于 AI 规则 + 模型双驱动融合 */
  @Column({ type: 'int', default: 50 })
  weight: number;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
