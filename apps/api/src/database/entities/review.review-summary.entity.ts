import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 评价摘要（文档 21.5）。
 *
 * 基于评价文本聚类生成商品优缺点摘要，帮助决策。
 * 当前为本地确定性实现（local-v1），待接入模型时替换算法、保持接口契约。
 */
@Entity('review_review_summary')
@Index(['tenantId', 'spuId'], { unique: true })
export class ReviewSummary extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  spuId: string;

  @Column({ type: 'int', default: 0 })
  avgScore: number;

  @Column({ type: 'int', default: 0 })
  totalCount: number;

  @Column({ type: 'int', default: 0 })
  positiveCount: number;

  @Column({ type: 'int', default: 0 })
  negativeCount: number;

  /** JSON 数组 */
  @Column({ type: 'text', nullable: true })
  positiveKeywords: string | null;

  /** JSON 数组 */
  @Column({ type: 'text', nullable: true })
  negativeKeywords: string | null;

  @Column({ type: 'text' })
  summary: string;

  /** 摘要版本（独立于基类乐观锁 version） */
  @Column({ type: 'int', default: 1 })
  summaryVersion: number;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
