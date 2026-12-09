import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 浏览足迹（文档 23.2）。
 *
 * 按时间窗口保留（默认保留最近 N 条或 N 天），超期滚动清理。
 * 仅用于「最近浏览」展示与推荐特征，不参与交易决策。
 */
@Entity('user_browsing_history')
export class BrowsingHistory extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  spuId: string;

  @Column({ type: 'varchar', length: 256 })
  productName: string;

  @Column({ type: 'varchar', length: 256, nullable: true })
  image: string | null;

  @Column({ type: 'bigint', default: 0 })
  price: string;

  /** 来源场景：SEARCH / DETAIL / RECOMMEND / CATEGORY */
  @Column({ type: 'varchar', length: 24, default: 'DETAIL' })
  source: string;

  /** 浏览时间（毫秒时间戳），用于按时间排序与清理 */
  @Column({ type: 'bigint', default: 0 })
  visitedAt: number;
}
