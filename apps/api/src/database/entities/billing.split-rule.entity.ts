import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 分账规则（文档 28.3）。
 *
 * 按订单层级与预设比例拆分实付金额，比例以基点存储（10000 = 100%）。
 * 规则随商家/层级配置，变更走版本递增，历史版本保留保证可复现。
 */
@Entity('billing_split_rule')
@Index(['tenantId', 'merchantId', 'level', 'version'], { unique: true })
export class SplitRule extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** 商家 ID，空表示平台通用规则 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  merchantId: string | null;

  /** 层级：PLATFORM / L1 / L2 / CHANNEL */
  @Index()
  @Column({ type: 'varchar', length: 16 })
  level: string;

  /** 分账比例，基点整数（10000 = 100%） */
  @Column({ type: 'int', default: 0 })
  ratio: number;

  /** 优先级，越小越优先（不足时按优先级分摊） */
  @Column({ type: 'int', default: 100 })
  priority: number;

  /** 规则版本，每次变更递增（独立于基类乐观锁 version） */
  @Column({ type: 'int', default: 1 })
  ruleVersion: number;

  /** 接收方类型：PLATFORM / MERCHANT / DEALER */
  @Column({ type: 'varchar', length: 16, default: 'PLATFORM' })
  receiverType: string;

  /** 接收方 ID（商家/经销商） */
  @Column({ type: 'varchar', length: 64, nullable: true })
  receiverId: string | null;

  @Column({ type: 'datetime', nullable: true })
  effectiveFrom: Date | null;

  @Column({ type: 'datetime', nullable: true })
  effectiveTo: Date | null;

  /** ACTIVE / DISABLED */
  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  remark: string | null;
}
