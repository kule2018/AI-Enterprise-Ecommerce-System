import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 评价问答（文档 21.5）。
 *
 * 基于评价与商品属性回答问题，答案须标注引用来源。
 * 当前为本地确定性实现（local-v1）。
 */
@Entity('review_review_question')
@Index(['tenantId', 'userId', 'createdAt'])
export class ReviewQuestion extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  spuId: string;

  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'text' })
  question: string;

  @Column({ type: 'text' })
  answer: string;

  /** JSON 数组：[{ reviewId, excerpt }] */
  @Column({ type: 'text', nullable: true })
  citations: string | null;

  /** JSON 数组：对比商品的 spuId */
  @Column({ type: 'text', nullable: true })
  relatedSpuIds: string | null;

  /** ANSWERED / FAILED */
  @Column({ type: 'varchar', length: 16, default: 'ANSWERED' })
  status: string;

  /** 实现来源标识，如 local-v1 */
  @Column({ type: 'varchar', length: 32, default: 'local-v1' })
  model: string;
}
