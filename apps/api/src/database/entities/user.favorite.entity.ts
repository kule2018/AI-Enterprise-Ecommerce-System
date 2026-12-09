import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * C 端商品收藏（文档 23.1）。
 *
 * 与 B2B 常购清单（b2b_favorite_list）语义不同：
 * 此处只做收藏与提醒，不承载复购与周期属性。
 */
@Entity('user_favorite')
export class Favorite extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  spuId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  skuId: string | null;

  /** 商品快照，便于列表展示 */
  @Column({ type: 'varchar', length: 256 })
  productName: string;

  @Column({ type: 'varchar', length: 128, nullable: true })
  skuName: string | null;

  @Column({ type: 'varchar', length: 256, nullable: true })
  image: string | null;

  /** 收藏时的价格（分），用于降价提醒对比 */
  @Column({ type: 'bigint', default: 0 })
  price: string;

  /** 收藏分组 */
  @Column({ type: 'varchar', length: 64, default: 'DEFAULT' })
  groupName: string;

  /** 是否开启降价提醒 */
  @Column({ type: 'boolean', default: false })
  notifyPriceDrop: boolean;

  /** 商品是否仍在售（下架后标记失效） */
  @Column({ type: 'boolean', default: true })
  valid: boolean;
}
