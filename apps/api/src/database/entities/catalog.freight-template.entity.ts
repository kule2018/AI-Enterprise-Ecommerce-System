import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 运费模板（文档 20.2）。
 *
 * 计费方式：BY_QUANTITY（按件）/ BY_WEIGHT（按重量）。
 * 模板优先于平台默认模板：商家自有模板 > 平台默认模板。
 */
@Entity('catalog_freight_template')
export class FreightTemplate extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** 所属商家（平台默认模板为空） */
  @Column({ type: 'varchar', length: 64, nullable: true })
  merchantId: string | null;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  /** BY_QUANTITY（按件）/ BY_WEIGHT（按重量） */
  @Column({ type: 'varchar', length: 16, default: 'BY_QUANTITY' })
  chargeType: string;

  /** 首件/首重数量 */
  @Column({ type: 'int', default: 1 })
  firstUnit: number;

  /** 首件/首重运费（分） */
  @Column({ type: 'bigint', default: 0 })
  firstFee: string;

  /** 续件/续重数量 */
  @Column({ type: 'int', default: 1 })
  additionalUnit: number;

  /** 续件/续重运费（分） */
  @Column({ type: 'bigint', default: 0 })
  additionalFee: string;

  /** 包邮门槛（分），0 表示不包邮 */
  @Column({ type: 'bigint', default: 0 })
  freeShippingThreshold: string;

  /** 偏远地区加价（分），0 表示不加价 */
  @Column({ type: 'bigint', default: 0 })
  remoteAreaSurcharge: string;

  /** 偏远地区省份列表 JSON：["新疆","西藏"] */
  @Column({ type: 'text', nullable: true })
  remoteAreas: string | null;

  /** 是否为平台默认模板 */
  @Column({ type: 'boolean', default: false })
  isDefault: boolean;

  /** ACTIVE / DISABLED */
  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
