import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 促销活动（满减/限时/批量折扣） */
@Entity('promo_activity')
export class Promotion extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  /** 类型：FULL_REDUCTION / LIMITED_TIME / BATCH_DISCOUNT / MEMBER_PRICE */
  @Column({ type: 'varchar', length: 24 })
  type: string;

  /** 规则 JSON：如 {"threshold":10000,"reduction":2000} */
  @Column({ type: 'text', nullable: true })
  rules: string | null;

  @Column({ type: 'bigint', default: 0 })
  thresholdAmount: string;

  @Column({ type: 'bigint', default: 0 })
  reductionAmount: string;

  @Column({ type: 'int', default: 100 })
  discountRate: number;

  @Column({ type: 'datetime', nullable: true })
  startAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  endAt: Date | null;

  /** 适用类目/商户 JSON */
  @Column({ type: 'text', nullable: true })
  scope: string | null;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
