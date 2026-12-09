import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 库存调拨单（文档 19.4）。
 *
 * 源仓 → 目标仓。调拨出库与入库成对出现，任一失败整体回滚。
 * 状态：CREATED（已创建）/ IN_TRANSIT（调拨中）/ RECEIVED（目标仓已签收）
 * / CANCELLED（已取消）
 */
@Entity('inv_stock_transfer')
export class StockTransfer extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  transferNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  fromWarehouseId: string;

  @Column({ type: 'varchar', length: 64 })
  toWarehouseId: string;

  /** 调拨明细 JSON：[{"skuId":"...","quantity":10}] */
  @Column({ type: 'text', nullable: true })
  items: string | null;

  /** CREATED / IN_TRANSIT / RECEIVED / CANCELLED */
  @Column({ type: 'varchar', length: 16, default: 'CREATED' })
  status: string;

  /** 是否已扣减源仓库存（出库完成） */
  @Column({ type: 'boolean', default: false })
  dispatched: boolean;

  /** 是否已增加目标仓库存（入库完成） */
  @Column({ type: 'boolean', default: false })
  received: boolean;

  @Column({ type: 'datetime', nullable: true })
  dispatchedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  receivedAt: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  operatorId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  remark: string | null;
}
