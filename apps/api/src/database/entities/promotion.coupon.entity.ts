import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 优惠券 */
@Entity('promo_coupon')
export class Coupon extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  name: string;

  /** 券类型：FULL_REDUCTION(满减) / DISCOUNT(折扣) / FIXED(固定额) */
  @Column({ type: 'varchar', length: 24 })
  type: string;

  /** 优惠金额（分） */
  @Column({ type: 'bigint', default: 0 })
  amount: string;

  /** 折扣率（百分比，如 88 表示 88 折） */
  @Column({ type: 'int', default: 100 })
  discountRate: number;

  /** 使用门槛（分） */
  @Column({ type: 'bigint', default: 0 })
  thresholdAmount: string;

  /** 发放总量 */
  @Column({ type: 'int', default: 0 })
  totalQuantity: number;

  @Column({ type: 'int', default: 0 })
  issuedQuantity: number;

  @Column({ type: 'int', default: 0 })
  usedQuantity: number;

  @Column({ type: 'datetime', nullable: true })
  startAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  endAt: Date | null;

  /** 限定类目 JSON */
  @Column({ type: 'text', nullable: true })
  categoryIds: string | null;

  /** 限定商户 JSON */
  @Column({ type: 'text', nullable: true })
  merchantIds: string | null;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
