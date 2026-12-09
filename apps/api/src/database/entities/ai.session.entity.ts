import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** AI 会话 */
@Entity('ai_session')
export class AiSession extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  sessionKey: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 128, default: '新会话' })
  title: string;

  @Column({ type: 'varchar', length: 16, default: 'CHAT' })
  scene: string;

  /** 上下文摘要（滑动窗口压缩后的结果） */
  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ type: 'int', default: 0 })
  messageCount: number;

  @Column({ type: 'int', default: 0 })
  totalTokens: number;

  @Column({ type: 'int', default: 0 })
  totalCostMicro: number;

  @Column({ type: 'datetime', nullable: true })
  lastActiveAt: Date | null;
}
