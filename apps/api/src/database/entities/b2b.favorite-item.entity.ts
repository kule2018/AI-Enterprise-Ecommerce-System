import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 常购清单条目 */
@Entity('b2b_favorite_item')
export class FavoriteItem extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  listId: string;

  @Column({ type: 'varchar', length: 64 })
  skuId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  spuId: string | null;

  @Column({ type: 'varchar', length: 256 })
  productName: string;

  /** 物料编码（BOM 导入使用） */
  @Column({ type: 'varchar', length: 64, nullable: true })
  materialCode: string | null;

  @Column({ type: 'int', default: 1 })
  quantity: number;

  @Column({ type: 'bigint', default: 0 })
  lastPrice: string;
}
