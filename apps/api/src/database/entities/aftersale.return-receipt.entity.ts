import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 退货入库单（文档 18.2 / 18.4）。
 *
 * 退货退款与换货类型必须先完成入库确认，才允许触发退款或换出发货，
 * 避免「未收到货已退款」。质检结果决定商品是否可再次销售。
 */
@Entity('aftersale_return_receipt')
export class ReturnReceipt extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  receiptNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** 关联售后单 */
  @Index()
  @Column({ type: 'varchar', length: 64 })
  afterSaleId: string;

  @Column({ type: 'varchar', length: 64 })
  orderId: string;

  @Column({ type: 'varchar', length: 64 })
  orderItemId: string;

  @Column({ type: 'varchar', length: 64 })
  skuId: string;

  /** 入库仓库 */
  @Column({ type: 'varchar', length: 64 })
  warehouseId: string;

  /** 申报退货数量 */
  @Column({ type: 'int', default: 0 })
  declaredQty: number;

  /** 实收数量 */
  @Column({ type: 'int', default: 0 })
  receivedQty: number;

  /** 质检通过数量（可再销售） */
  @Column({ type: 'int', default: 0 })
  qualifiedQty: number;

  /** 质检不合格数量（残次品） */
  @Column({ type: 'int', default: 0 })
  unqualifiedQty: number;

  /**
   * 质检结论：PENDING（待质检）/ PASSED（合格）/ PARTIAL（部分合格）/ FAILED（不合格）
   */
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  qualityStatus: string;

  /**
   * 入库状态：CREATED（已创建，待寄回）/ IN_TRANSIT（运输中）
   * / RECEIVED（已收货待质检）/ QUALIFIED（质检完成，可结算）/ REJECTED（拒收）
   */
  @Column({ type: 'varchar', length: 24, default: 'CREATED' })
  status: string;

  /** 买家回寄物流单号 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  returnTrackingNo: string | null;

  /** 回寄物流公司 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  returnLogisticsName: string | null;

  /** 是否已回补库存 */
  @Column({ type: 'boolean', default: false })
  stockRestored: boolean;

  @Column({ type: 'datetime', nullable: true })
  receivedAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  qualifiedAt: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  inspectorId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  remark: string | null;

  /** 质检明细 JSON：[{skuId,qualified,reason}] */
  @Column({ type: 'text', nullable: true })
  qualityDetail: string | null;
}
