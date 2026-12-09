import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import {
  ProposalRiskLevel,
  ProposalStatus,
  ProposalType,
} from '../../common/constants/enums';

/**
 * AI 提案：Agent 写操作的唯一通道。
 * 落地约束 #5：Agent 无数据库直连，写操作必须生成提案并走业务链路。
 */
@Entity('ai_proposal')
export class Proposal extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  proposalNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 64 })
  sessionId: string;

  @Column({ type: 'varchar', length: 32 })
  type: ProposalType;

  @Column({ type: 'varchar', length: 16, default: ProposalStatus.PENDING })
  status: ProposalStatus;

  @Column({ type: 'varchar', length: 16, default: ProposalRiskLevel.LOW })
  riskLevel: ProposalRiskLevel;

  /** 提案内容 JSON：{items:[{skuId,quantity}],...} */
  @Column({ type: 'text' })
  payload: string;

  /** 用户可读的提案摘要 */
  @Column({ type: 'text', nullable: true })
  summary: string | null;

  /** 一次性票据，绑定提案与用户，防 CSRF/越权确认 */
  @Column({ type: 'varchar', length: 128 })
  oneTimeTicket: string;

  @Column({ type: 'datetime', nullable: true })
  expiresAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  confirmedAt: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  executedBy: string | null;

  /** 执行结果（订单号等） */
  @Column({ type: 'text', nullable: true })
  result: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  traceId: string | null;

  @Column({ type: 'text', nullable: true })
  rejectReason: string | null;

  /** 风控评估明细 JSON：{decision,riskScore,hitRules} */
  @Column({ type: 'text', nullable: true })
  riskDetail: string | null;

  /** 审批人 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  approverId: string | null;

  @Column({ type: 'datetime', nullable: true })
  approvedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  approvalRemark: string | null;
}
