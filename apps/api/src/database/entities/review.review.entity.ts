import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 商品评价（文档 21 章）。
 *
 * 评价与订单行绑定，一条订单行可多次部分评价（追评）。
 * 状态：PENDING（待审核）/ APPROVED（已通过）/ REJECTED（已驳回）
 */
@Entity('review_review')
export class Review extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  orderItemId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  spuId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  skuId: string;

  /** 商品快照 */
  @Column({ type: 'varchar', length: 256 })
  productName: string;

  @Column({ type: 'varchar', length: 128, nullable: true })
  skuName: string | null;

  @Column({ type: 'varchar', length: 256, nullable: true })
  image: string | null;

  /** 总体评分 1-5 */
  @Column({ type: 'int', default: 5 })
  score: number;

  /** 维度评分 JSON：{"describe":5,"service":5,"shipping":5,"logistics":5} */
  @Column({ type: 'text', nullable: true })
  dimensionScores: string | null;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  /** 图片/视频 URL JSON 数组 */
  @Column({ type: 'text', nullable: true })
  mediaUrls: string | null;

  /** 是否匿名 */
  @Column({ type: 'boolean', default: false })
  anonymous: boolean;

  /** 是否追评 */
  @Column({ type: 'boolean', default: false })
  isAppend: boolean;

  /** 追评关联的主评价 id */
  @Column({ type: 'varchar', length: 64, nullable: true })
  parentReviewId: string | null;

  /** 商家回复内容 */
  @Column({ type: 'text', nullable: true })
  merchantReply: string | null;

  @Column({ type: 'datetime', nullable: true })
  merchantRepliedAt: Date | null;

  /** PENDING / APPROVED / REJECTED */
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  auditStatus: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  auditorId: string | null;

  @Column({ type: 'datetime', nullable: true })
  auditedAt: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  auditRemark: string | null;

  /** 买家标记「有用」计数 */
  @Column({ type: 'int', default: 0 })
  helpfulCount: number;
}
