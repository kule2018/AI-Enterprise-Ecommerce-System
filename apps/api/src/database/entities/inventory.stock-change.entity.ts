import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { StockChangeType } from '../../common/constants/enums';

/** 库存变更流水（可追溯） */
@Entity('inv_stock_change')
export class StockChange extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  skuId: string;

  @Column({ type: 'varchar', length: 64 })
  warehouseId: string;

  @Column({ type: 'varchar', length: 16 })
  changeType: StockChangeType;

  /** 变动数量（正=增加，负=减少） */
  @Column({ type: 'int' })
  quantity: number;

  @Column({ type: 'int' })
  beforeQty: number;

  @Column({ type: 'int' })
  afterQty: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  bizId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  operatorId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  remark: string | null;
}
