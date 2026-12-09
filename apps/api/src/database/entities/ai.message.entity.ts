import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** AI 会话消息 */
@Entity('ai_message')
export class AiMessage extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  sessionId: string;

  @Column({ type: 'varchar', length: 16 })
  role: 'user' | 'assistant' | 'system' | 'tool';

  @Column({ type: 'text' })
  content: string;

  /** 工具调用信息 JSON */
  @Column({ type: 'text', nullable: true })
  toolCalls: string | null;

  /** 关联提案 id */
  @Column({ type: 'varchar', length: 64, nullable: true })
  proposalId: string | null;

  @Column({ type: 'int', default: 0 })
  tokens: number;

  @Column({ type: 'int', default: 0 })
  costMicro: number;

  @Column({ type: 'int', default: 0 })
  latencyMs: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  model: string | null;

  /** RAG 引用溯源 JSON */
  @Column({ type: 'text', nullable: true })
  citations: string | null;
}
