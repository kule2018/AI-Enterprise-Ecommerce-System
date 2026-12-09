import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 发货单 */
@Entity('ful_shipment')
export class Shipment extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  shipmentNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Column({ type: 'varchar', length: 64 })
  warehouseId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  merchantId: string | null;

  /** 物流公司编码 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  logisticsCode: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  logisticsName: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  trackingNo: string | null;

  /** PENDING / SHIPPED / DELIVERED / SIGNED / EXCEPTION */
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  status: string;

  @Column({ type: 'datetime', nullable: true })
  shippedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  signedAt: Date | null;

  /** 超时未发货预警时间 */
  @Column({ type: 'datetime', nullable: true })
  deadlineAt: Date | null;

  /** 分摊到本发货单的商品小计（分），拆单后用于结算归属 */
  @Column({ type: 'bigint', default: 0 })
  subtotal: string;

  /** 分摊到本发货单的优惠金额（分） */
  @Column({ type: 'bigint', default: 0 })
  discountAmount: string;

  @Column({ type: 'text', nullable: true })
  items: string | null;
}
