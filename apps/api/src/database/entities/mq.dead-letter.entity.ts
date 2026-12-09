import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 事件死信（文档 9.2：消息重试与死信）。
 * 内存死信队列易丢失，落库后可查询、重放、审计。
 */
@Entity('mq_dead_letter')
export class DeadLetter extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  eventId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  type: string;

  @Column({ type: 'varchar', length: 64 })
  topic: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  aggregateId: string | null;

  @Column({ type: 'bigint' })
  occurredAt: string;

  @Column({ type: 'text' })
  payload: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  traceId: string | null;

  /** PENDING / REPLAYED / DISCARDED */
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  status: string;

  @Column({ type: 'int', default: 0 })
  retryCount: number;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @Column({ type: 'datetime', nullable: true })
  replayedAt: Date | null;
}
