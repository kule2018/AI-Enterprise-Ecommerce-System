import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * Webhook 订阅（文档 24.3）。
 *
 * 应用可订阅事件（订单创建、支付成功、发货、售后状态、结算单生成），
 * 投递为异步 POST，携带签名头，接收方按签名校验并按事件 ID 去重。
 */
@Entity('open_webhook_subscription')
export class WebhookSubscription extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  appId: string;

  /** 事件类型，如 ORDER_CREATED / PAYMENT_SUCCESS */
  @Index()
  @Column({ type: 'varchar', length: 64 })
  eventType: string;

  @Column({ type: 'varchar', length: 512 })
  callbackUrl: string;

  /** 回调签名密钥（仅本方与订阅方可见） */
  @Column({ type: 'varchar', length: 128 })
  secret: string;

  /** ACTIVE / DISABLED */
  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description: string | null;

  /** 最近一次投递时间 */
  @Column({ type: 'datetime', nullable: true })
  lastDeliveryAt: Date | null;

  /** 累计失败次数 */
  @Column({ type: 'int', default: 0 })
  failureCount: number;
}
