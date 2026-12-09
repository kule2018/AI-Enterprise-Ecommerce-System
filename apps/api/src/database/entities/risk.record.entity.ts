import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 风险交易记录（文档 11.4 风控管理 / 11.5 AI 交易风控） */
@Entity('risk_record')
export class RiskRecord extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  orderId: string | null;

  /** 风险类型：BRUSH_ORDER / STOLEN_CARD / ABNORMAL_FREQUENCY */
  @Column({ type: 'varchar', length: 32 })
  riskType: string;

  /** 规则命中 + 模型评分的融合风险分（0-100） */
  @Column({ type: 'int', default: 0 })
  riskScore: number;

  /** 命中规则 JSON */
  @Column({ type: 'text', nullable: true })
  hitRules: string | null;

  /** ALLOW / REVIEW / BLOCK */
  @Column({ type: 'varchar', length: 16, default: 'ALLOW' })
  decision: string;

  /** PENDING / APPROVED / REJECTED */
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  status: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  auditorId: string | null;

  @Column({ type: 'text', nullable: true })
  detail: string | null;
}
