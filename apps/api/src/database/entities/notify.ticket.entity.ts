import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 客服工单（文档 22.4）。
 *
 * 状态：OPEN（待受理）/ PROCESSING（处理中）/ PENDING_USER（待用户回复）
 * / RESOLVED（已解决）/ CLOSED（已关闭）。
 */
@Entity('notify_ticket')
export class Ticket extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  ticketNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** 来源：USER（用户主动）/ SYSTEM（系统触发）/ OPERATOR（运营发起） */
  @Column({ type: 'varchar', length: 16, default: 'USER' })
  source: string;

  /** 工单类型：ORDER / PAYMENT / AFTERSALE / LOGISTICS / COMPLAINT / OTHER */
  @Column({ type: 'varchar', length: 32, default: 'OTHER' })
  type: string;

  /** 优先级：LOW / NORMAL / HIGH / URGENT */
  @Column({ type: 'varchar', length: 16, default: 'NORMAL' })
  priority: string;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  /** 关联业务单据 */
  @Column({ type: 'varchar', length: 32, nullable: true })
  bizType: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  bizId: string | null;

  /** 提交人 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  submitterId: string | null;

  /** 处理人 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  assigneeId: string | null;

  /** OPEN / PROCESSING / PENDING_USER / RESOLVED / CLOSED */
  @Column({ type: 'varchar', length: 16, default: 'OPEN' })
  status: string;

  /** SLA 响应时限 */
  @Column({ type: 'datetime', nullable: true })
  dueAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  firstResponseAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  resolvedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  closedAt: Date | null;

  /** 处理记录 JSON：[{action,operatorId,operatorType,content,createdAt}] */
  @Column({ type: 'text', nullable: true })
  records: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  resolution: string | null;
}
