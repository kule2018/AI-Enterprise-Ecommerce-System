import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 行为特征事件（文档 23.3）。
 *
 * 采集事件：曝光、点击、收藏、加购、下单、支付、搜索、评价。
 * 事件统一命名与版本化，携带 TraceId 与租户标识。
 * 特征版本与模型版本绑定，保证可复现。
 */
@Entity('user_behavior_event')
@Index(['tenantId', 'userId', 'occurredAt'])
export class BehaviorEvent extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64, nullable: true })
  userId: string | null;

  /** EXPOSURE / CLICK / FAVORITE / CART / ORDER / PAY / SEARCH / REVIEW */
  @Index()
  @Column({ type: 'varchar', length: 24 })
  eventType: string;

  @Column({ type: 'varchar', length: 64 })
  eventName: string;

  @Column({ type: 'int', default: 1 })
  eventVersion: number;

  @Column({ type: 'varchar', length: 24, nullable: true })
  targetType: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  targetId: string | null;

  @Column({ type: 'text', nullable: true })
  payload: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  traceId: string | null;

  @Index()
  @Column({ type: 'datetime' })
  occurredAt: Date;

  @Column({ type: 'int', default: 1 })
  featureVersion: number;
}
