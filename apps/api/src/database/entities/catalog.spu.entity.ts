import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** SPU：商品聚合根 */
@Entity('catalog_spu')
export class Spu extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** 所属商家/供应商 id（平台自营可为空） */
  @Column({ type: 'varchar', length: 64, nullable: true })
  merchantId: string | null;

  @Column({ type: 'varchar', length: 128 })
  title: string;

  @Column({ type: 'text', nullable: true })
  subTitle: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  categoryId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  brandId: string | null;

  /** 规格属性定义 JSON：[{"name":"颜色","values":["红","蓝"]}] */
  @Column({ type: 'text', nullable: true })
  specDefinition: string | null;

  /** 关键参数 JSON */
  @Column({ type: 'text', nullable: true })
  attributes: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** 主图 JSON 数组 */
  @Column({ type: 'text', nullable: true })
  images: string | null;

  /** 划线价（分） */
  @Column({ type: 'bigint', default: 0 })
  marketPrice: string;

  /** 最小售价（分），冗余便于列表展示 */
  @Column({ type: 'bigint', default: 0 })
  minPrice: string;

  @Column({ type: 'int', default: 0 })
  sales: number;

  /** 已通过评价数（由评价域聚合回写） */
  @Column({ type: 'int', default: 0 })
  reviewCount: number;

  /** 平均评分（由评价域聚合回写，保留两位小数） */
  @Column({ type: 'decimal', precision: 3, scale: 2, default: 0 })
  rating: number;

  /** 语义检索向量（JSON 数组），由 Embedding 生成 */
  @Column({ type: 'text', nullable: true })
  embedding: string | null;

  /** 审核状态：PENDING / APPROVED / REJECTED */
  @Column({ type: 'varchar', length: 16, default: 'APPROVED' })
  auditStatus: string;

  /** 上下架状态：DRAFT / ON_SALE / OFF_SALE */
  @Column({ type: 'varchar', length: 16, default: 'DRAFT' })
  status: string;

  @Column({ type: 'datetime', nullable: true })
  publishedAt: Date | null;
}
