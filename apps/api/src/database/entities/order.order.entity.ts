import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { OrderStatus, OrderType } from '../../common/constants/enums';

/** 订单聚合根 */
@Entity('order_order')
export class Order extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  orderNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  /** 下单用户所属组织（数据权限用） */
  @Column({ type: 'varchar', length: 64, nullable: true })
  orgId: string | null;

  @Column({ type: 'varchar', length: 16, default: OrderType.B2C })
  orderType: OrderType;

  @Column({ type: 'varchar', length: 16, default: OrderStatus.PENDING_PAYMENT })
  status: OrderStatus;

  /** 商品总额（分） */
  @Column({ type: 'bigint', default: 0 })
  totalAmount: string;

  /** 优惠金额（分） */
  @Column({ type: 'bigint', default: 0 })
  discountAmount: string;

  /** 运费（分） */
  @Column({ type: 'bigint', default: 0 })
  freightAmount: string;

  /** 实付金额（分） */
  @Column({ type: 'bigint', default: 0 })
  payAmount: string;

  /** 已退款金额（分） */
  @Column({ type: 'bigint', default: 0 })
  refundAmount: string;

  @Column({ type: 'varchar', length: 32, default: 'CNY' })
  currency: string;

  /** 收货人快照 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  receiverId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  receiverName: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  receiverPhone: string | null;

  @Column({ type: 'varchar', length: 256, nullable: true })
  receiverAddress: string | null;

  /** 履约仓库 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  warehouseId: string | null;

  /** 幂等键 */
  @Column({ type: 'varchar', length: 128, nullable: true })
  idempotencyKey: string | null;

  @Column({ type: 'text', nullable: true })
  remark: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  cancelReason: string | null;

  @Column({ type: 'datetime', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  shippedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  completedAt: Date | null;

  /** 待支付关单时间 */
  @Column({ type: 'datetime', nullable: true })
  closeDeadline: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  source: string | null;
}
