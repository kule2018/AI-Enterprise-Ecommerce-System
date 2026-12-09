import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 消息通知（文档 22 章）。
 *
 * 模板化渲染，业务侧只传参数不传文案。
 * 渠道：INAPP（站内信）/ SMS（短信）/ EMAIL（邮件）/ PUSH / WEBHOOK。
 */
@Entity('notify_notification')
export class Notification extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** 接收人类型：USER / MERCHANT / OPERATOR */
  @Column({ type: 'varchar', length: 16, default: 'USER' })
  recipientType: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  recipientId: string;

  /** 渠道：INAPP / SMS / EMAIL / PUSH / WEBHOOK */
  @Column({ type: 'varchar', length: 16, default: 'INAPP' })
  channel: string;

  /** 模板编码 */
  @Column({ type: 'varchar', length: 64 })
  templateCode: string;

  /** 模板参数 JSON */
  @Column({ type: 'text', nullable: true })
  params: string | null;

  /** 渲染后的标题 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  title: string | null;

  /** 渲染后的内容 */
  @Column({ type: 'text', nullable: true })
  content: string | null;

  /** 业务类型：ORDER / PAYMENT / AFTERSALE / SETTLEMENT / RISK */
  @Column({ type: 'varchar', length: 32, nullable: true })
  bizType: string | null;

  /** 业务单据号 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  bizId: string | null;

  /** PENDING / SENT / FAILED / READ */
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  status: string;

  @Column({ type: 'int', default: 0 })
  retryCount: number;

  @Column({ type: 'datetime', nullable: true })
  sentAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  readAt: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  errorMessage: string | null;

  /** 是否为交易类通知（不可退订） */
  @Column({ type: 'boolean', default: true })
  transactional: boolean;
}
