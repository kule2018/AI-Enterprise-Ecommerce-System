import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 订单明细 */
@Entity('order_order_item')
export class OrderItem extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  skuId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  spuId: string | null;

  /** 商品快照，保证历史订单不受商品改名影响 */
  @Column({ type: 'varchar', length: 256 })
  productName: string;

  @Column({ type: 'varchar', length: 128, nullable: true })
  skuName: string | null;

  @Column({ type: 'varchar', length: 256, nullable: true })
  image: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  specs: string | null;

  @Column({ type: 'int', default: 1 })
  quantity: number;

  /** 下单单价（分） */
  @Column({ type: 'bigint', default: 0 })
  unitPrice: string;

  /** 行小计（分） */
  @Column({ type: 'bigint', default: 0 })
  subtotal: string;

  /** 行优惠（分） */
  @Column({ type: 'bigint', default: 0 })
  discountAmount: string;

  /** 已退货数量 */
  @Column({ type: 'int', default: 0 })
  returnedQty: number;

  @Column({ type: 'bigint', default: 0 })
  refundedAmount: string;
}
