import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 用户优惠券 */
@Entity('promo_user_coupon')
export class UserCoupon extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 64 })
  couponId: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  @Column({ type: 'varchar', length: 24 })
  type: string;

  @Column({ type: 'bigint', default: 0 })
  amount: string;

  @Column({ type: 'int', default: 100 })
  discountRate: number;

  @Column({ type: 'bigint', default: 0 })
  thresholdAmount: string;

  /** UNUSED / LOCKED / USED / EXPIRED */
  @Column({ type: 'varchar', length: 16, default: 'UNUSED' })
  status: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  orderId: string | null;

  @Column({ type: 'datetime', nullable: true })
  usedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  expireAt: Date | null;
}
