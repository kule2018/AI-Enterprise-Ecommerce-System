import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 库存盘点单（文档 19.4）。
 *
 * 盘点单记录账面快照与实盘结果，差异生成库存调整流水。
 * 状态：CREATED（已创建待盘点）/ COUNTING（盘点中）
 * / APPROVED（差异已审批并调整）/ CLOSED（已关闭）
 */
@Entity('inv_stocktake')
export class Stocktake extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  stocktakeNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  warehouseId: string;

  /**
   * 盘点范围 JSON：{"skuIds":["..."],"categoryId":"..."}
   * 为空表示全仓盘点。
   */
  @Column({ type: 'text', nullable: true })
  scope: string | null;

  /** CREATED / COUNTING / APPROVED / CLOSED */
  @Column({ type: 'varchar', length: 16, default: 'CREATED' })
  status: string;

  /** 盘点明细 JSON：[{"skuId":"...","bookQty":10,"actualQty":9,"diffQty":-1}] */
  @Column({ type: 'text', nullable: true })
  items: string | null;

  /** 差异 SKU 行数 */
  @Column({ type: 'int', default: 0 })
  diffCount: number;

  /** 差异合计（正数盘盈，负数盘亏） */
  @Column({ type: 'int', default: 0 })
  diffQuantity: number;

  /** 差异金额（分，盘盈为正） */
  @Column({ type: 'bigint', default: 0 })
  diffAmount: string;

  @Column({ type: 'datetime', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  finishedAt: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  operatorId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  approverId: string | null;

  @Column({ type: 'datetime', nullable: true })
  approvedAt: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  remark: string | null;
}
