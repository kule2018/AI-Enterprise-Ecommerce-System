import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 知识库文档（RAG） */
@Entity('ai_knowledge')
export class Knowledge extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 128 })
  title: string;

  @Column({ type: 'varchar', length: 24, default: 'FAQ' })
  type: string;

  @Column({ type: 'text' })
  content: string;

  /** 切分后的片段 JSON: [{index,text,embedding}] */
  @Column({ type: 'text', nullable: true })
  chunks: string | null;

  @Column({ type: 'varchar', length: 32, default: 'PARSED' })
  status: string;

  @Column({ type: 'int', default: 0 })
  chunkCount: number;

  /** RAG 命中次数 */
  @Column({ type: 'int', default: 0 })
  hitCount: number;

  @Column({ type: 'datetime', nullable: true })
  lastHitAt: Date | null;
}
