import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { DiscountStackPolicy } from '../../common/constants/enums';

/**
 * 优惠叠加规则（文档 17.3）：
 * 约束「哪一类优惠可叠加、以何种顺序裁决」。
 * 租户级配置，未配置时使用默认策略（活动与券互斥取大）。
 */
@Entity('promo_stack_rule')
export class DiscountStackRule extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** 规则名称 */
  @Column({ type: 'varchar', length: 128 })
  name: string;

  /** 裁决策略：EXCLUSIVE / STACKABLE / PRIORITY */
  @Column({ type: 'varchar', length: 16, default: DiscountStackPolicy.EXCLUSIVE })
  policy: DiscountStackPolicy;

  /**
   * 参与裁决的优惠类型集合 JSON：["FULL_REDUCTION","DISCOUNT"]
   * 同组内的优惠按 policy 裁决；不同组之间可叠加。
   */
  @Column({ type: 'text', nullable: true })
  groupTypes: string | null;

  /** 组名：同 groupName 的优惠视为同一互斥组 */
  @Column({ type: 'varchar', length: 32, default: 'DEFAULT' })
  groupName: string;

  /** 优先级，数值越小越优先（PRIORITY 策略生效） */
  @Column({ type: 'int', default: 100 })
  priority: number;

  /** ACTIVE / DISABLED */
  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
