import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 通知订阅偏好（文档 22.5）。
 *
 * 用户可按模板与渠道订阅/退订通知类别。
 * 交易类通知不可退订：isSubscribed 对 transactional 模板始终返回 true。
 */
@Entity('notify_notification_preference')
@Index(['tenantId', 'userId', 'templateCode', 'channel'], { unique: true })
export class NotificationPreference extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 64 })
  templateCode: string;

  @Column({ type: 'varchar', length: 16 })
  channel: string;

  @Column({ type: 'boolean', default: true })
  subscribed: boolean;

  /** 模板是否交易类（冗余快照，用于前端展示） */
  @Column({ type: 'boolean', default: false })
  transactional: boolean;
}
