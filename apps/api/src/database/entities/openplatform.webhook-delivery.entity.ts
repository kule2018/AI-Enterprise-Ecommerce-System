import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * Webhook 投递记录（文档 24.3）。
 *
 * 至少一次语义：失败按指数退避重试，超过上限进入 DEAD（死信），
 * 支持运营手动重投。每次投递携带事件 ID，接收方按事件 ID 去重。
 */
@Entity('open_webhook_delivery')
export class WebhookDelivery extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  appId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  subscriptionId: string;

  /** 事件 ID：同一事件多次投递保持不变，用于接收方去重 */
  @Index()
  @Column({ type: 'varchar', length: 64 })
  eventId: string;

  @Column({ type: 'varchar', length: 64 })
  eventType: string;

  /** 事件体 JSON */
  @Column({ type: 'text' })
  payload: string;

  /** PENDING / SUCCESS / FAILED / DEAD */
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  status: string;

  @Column({ type: 'int', default: 0 })
  attemptCount: number;

  @Column({ type: 'int', nullable: true })
  responseCode: number | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  lastError: string | null;

  @Column({ type: 'datetime', nullable: true })
  nextRetryAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  deliveredAt: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  traceId: string | null;
}
