import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** SKU：最小库存/价格单元 */
@Entity('catalog_sku')
export class Sku extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  spuId: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  /** 规格属性组合 JSON：{"颜色":"红","尺码":"XL"} */
  @Column({ type: 'text', nullable: true })
  specs: string | null;

  /** 售价（分） */
  @Column({ type: 'bigint', default: 0 })
  price: string;

  /** 成本价（分） */
  @Column({ type: 'bigint', default: 0 })
  costPrice: string;

  /** 划线价（分） */
  @Column({ type: 'bigint', default: 0 })
  marketPrice: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  barcode: string | null;

  @Column({ type: 'varchar', length: 256, nullable: true })
  image: string | null;

  /** 可售库存（事实源在库存域，这里为冗余展示） */
  @Column({ type: 'int', default: 0 })
  stock: number;

  /** 安全库存，低于则预警 */
  @Column({ type: 'int', default: 0 })
  safetyStock: number;

  @Column({ type: 'int', default: 0 })
  warningStock: number;

  @Column({ type: 'int', default: 0 })
  weight: number;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
