import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AfterSale } from '../../database/entities/aftersale.after-sale.entity';
import { ReturnReceipt } from '../../database/entities/aftersale.return-receipt.entity';
import { Order } from '../../database/entities/order.order.entity';
import { OrderItem } from '../../database/entities/order.order-item.entity';
import { AfterSaleType, OrderStatus } from '../../common/constants/enums';
import { PaymentService } from '../payment/payment.service';
import { InventoryService } from '../inventory/inventory.service';
import { DataScopeService, DataScopeUser } from '../user/data-scope.service';
import { OutboxService } from '../../common/modules/outbox/outbox.service';
import { generateBizNo } from '../../common/utils/id';
import { mulMoney } from '../../common/utils/money';

export interface ApplyAfterSaleDto {
  orderId: string;
  orderItemId: string;
  userId: string;
  type?: AfterSaleType;
  quantity: number;
  reason?: string;
  evidence?: any;
}

/**
 * 售后服务（文档 6.6 / 18 章）：
 * 退款、退货、换货申请与审核；涉及资金/库存的操作生成售后提案，确认后由业务链路幂等执行。
 *
 * 逆向履约闭环：
 * - 仅退款（REFUND_ONLY）：审核通过即发起退款。
 * - 退货退款（RETURN_REFUND）：审核通过后等待买家回寄 → 入库收货 → 质检 → 确认合格后才退款。
 * - 换货（EXCHANGE）：审核通过后等待回寄 → 入库 → 换出发货，不产生资金流水。
 */
@Injectable()
export class AfterSaleService {
  private readonly logger = new Logger(AfterSaleService.name);

  constructor(
    @InjectRepository(AfterSale)
    private readonly afterSaleRepo: Repository<AfterSale>,
    @InjectRepository(ReturnReceipt)
    private readonly returnReceiptRepo: Repository<ReturnReceipt>,
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly itemRepo: Repository<OrderItem>,
    private readonly paymentService: PaymentService,
    private readonly inventoryService: InventoryService,
    private readonly dataScopeService: DataScopeService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * 发布售后状态变更事件（供通知中心与开放平台 Webhook 消费）。
   */
  private async emitStatusChanged(
    afterSale: AfterSale,
    remark?: string,
  ): Promise<void> {
    await this.outbox.enqueue(
      'aftersale.status.changed',
      'ecommerce.aftersale.events',
      afterSale.id,
      {
        tenantId: afterSale.tenantId,
        afterSaleId: afterSale.id,
        afterSaleNo: afterSale.afterSaleNo,
        orderId: afterSale.orderId,
        type: afterSale.type,
        status: afterSale.status,
        remark: remark ?? afterSale.auditRemark ?? null,
      },
    );
  }

  async apply(dto: ApplyAfterSaleDto): Promise<AfterSale> {
    const order = await this.orderRepo.findOne({
      where: { id: dto.orderId },
    });
    if (!order) throw new NotFoundException('订单不存在');
    if (order.userId !== dto.userId) {
      throw new BadRequestException('无权对该订单申请售后');
    }
    if (
      ![OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.RECEIVED, OrderStatus.COMPLETED].includes(
        order.status,
      )
    ) {
      throw new BadRequestException(`当前订单状态不支持售后: ${order.status}`);
    }

    const item = await this.itemRepo.findOne({
      where: { id: dto.orderItemId },
    });
    if (!item || item.orderId !== dto.orderId) {
      throw new NotFoundException('订单明细不存在');
    }
    const maxReturn = item.quantity - item.returnedQty;
    if (dto.quantity <= 0 || dto.quantity > maxReturn) {
      throw new BadRequestException(`可申请数量为 ${maxReturn}`);
    }

    const amount = this.calculateRefundAmount(item, dto.quantity);

    const afterSale = await this.afterSaleRepo.save(
      this.afterSaleRepo.create({
        afterSaleNo: generateBizNo('AS'),
        tenantId: order.tenantId,
        orderId: order.id,
        userId: dto.userId,
        orderItemId: dto.orderItemId,
        type: dto.type ?? AfterSaleType.REFUND_ONLY,
        quantity: dto.quantity,
        refundAmount: String(amount),
        status: 'APPLIED',
        reason: dto.reason ?? null,
        evidence: dto.evidence ? JSON.stringify(dto.evidence) : null,
      }),
    );

    return afterSale;
  }

  /**
   * 计算可退金额：按行实付金额（含行级优惠分摊），不能用商品原价，
   * 否则退款额会超过支付单的可退余额。
   */
  private calculateRefundAmount(item: OrderItem, quantity: number): number {
    const lineSubtotal = mulMoney(Number(item.unitPrice), item.quantity);
    const lineDiscount = Number(item.discountAmount ?? 0);
    const linePaid = Math.max(0, lineSubtotal - lineDiscount);
    const unitPaid =
      item.quantity > 0 ? Math.round(linePaid / item.quantity) : 0;
    return mulMoney(unitPaid, quantity);
  }

  /**
   * 审核售后单（文档 18.3）。
   *
   * 驳回 -> REJECTED。
   * 通过 -> 按类型分流：
   * - REFUND_ONLY：立即发起退款，进入 PROCESSING。
   * - RETURN_REFUND / EXCHANGE：创建退货入库单，进入 WAITING_RETURN，
   *   等待买家回寄与入库质检后再决定退款或换货。
   */
  async audit(
    afterSaleId: string,
    auditorId: string,
    approved: boolean,
    remark?: string,
  ): Promise<AfterSale> {
    const afterSale = await this.afterSaleRepo.findOne({
      where: { id: afterSaleId },
    });
    if (!afterSale) throw new NotFoundException('售后单不存在');
    if (afterSale.status !== 'APPLIED') {
      throw new BadRequestException(`售后单状态不允许审核: ${afterSale.status}`);
    }

    afterSale.auditorId = auditorId;
    afterSale.auditedAt = new Date();
    afterSale.auditRemark = remark ?? null;

    if (!approved) {
      afterSale.status = 'REJECTED';
      const rejected = await this.afterSaleRepo.save(afterSale);
      await this.emitStatusChanged(rejected, remark);
      return rejected;
    }

    afterSale.status = 'APPROVED';
    const saved = await this.afterSaleRepo.save(afterSale);

    // 仅退款：审核通过即发起退款（业务链路幂等执行）
    if (saved.type === AfterSaleType.REFUND_ONLY) {
      const refund = await this.paymentService.applyRefund({
        orderId: saved.orderId,
        userId: saved.userId,
        amount: Number(saved.refundAmount),
        reason: saved.reason ?? undefined,
        afterSaleId: saved.id,
      });
      saved.refundId = refund.id;
      saved.status = 'PROCESSING';
      const processing = await this.afterSaleRepo.save(saved);
      await this.emitStatusChanged(processing, remark);
      return processing;
    }

    // 退货退款 / 换货：等待买家回寄，先不入库不退资金
    await this.createReturnReceipt(saved);
    saved.status = 'WAITING_RETURN';
    const waiting = await this.afterSaleRepo.save(saved);
    await this.emitStatusChanged(waiting, remark);
    return waiting;
  }

  /**
   * 创建退货入库单（等待买家回寄）。
   */
  private async createReturnReceipt(afterSale: AfterSale): Promise<ReturnReceipt> {
    const item = await this.itemRepo.findOne({
      where: { id: afterSale.orderItemId },
    });
    const order = await this.orderRepo.findOne({
      where: { id: afterSale.orderId },
    });
    const receipt = await this.returnReceiptRepo.save(
      this.returnReceiptRepo.create({
        receiptNo: generateBizNo('RRC'),
        tenantId: afterSale.tenantId,
        afterSaleId: afterSale.id,
        orderId: afterSale.orderId,
        orderItemId: afterSale.orderItemId,
        skuId: item?.skuId ?? '',
        warehouseId: order?.warehouseId ?? '',
        declaredQty: afterSale.quantity,
        receivedQty: 0,
        qualifiedQty: 0,
        unqualifiedQty: 0,
        qualityStatus: 'PENDING',
        status: 'CREATED',
        stockRestored: false,
      }),
    );
    return receipt;
  }

  /**
   * 买家填写回寄物流信息（入库单 CREATED → IN_TRANSIT）。
   */
  async submitReturnTracking(
    afterSaleId: string,
    userId: string,
    dto: { trackingNo: string; logisticsName?: string },
  ): Promise<ReturnReceipt> {
    const afterSale = await this.afterSaleRepo.findOne({
      where: { id: afterSaleId },
    });
    if (!afterSale) throw new NotFoundException('售后单不存在');
    if (afterSale.userId !== userId) {
      throw new BadRequestException('无权操作该售后单');
    }
    if (afterSale.status !== 'WAITING_RETURN') {
      throw new BadRequestException(
        `当前售后单状态不允许填写回寄信息: ${afterSale.status}`,
      );
    }
    if (!dto?.trackingNo) {
      throw new BadRequestException('回寄物流单号不能为空');
    }

    const receipt = await this.getReceiptByAfterSale(afterSaleId);
    receipt.returnTrackingNo = dto.trackingNo;
    receipt.returnLogisticsName = dto.logisticsName ?? null;
    receipt.status = 'IN_TRANSIT';
    return this.returnReceiptRepo.save(receipt);
  }

  /**
   * 仓库收货（入库单 IN_TRANSIT → RECEIVED），登记实收数量。
   */
  async receiveReturn(
    receiptId: string,
    operatorId: string,
    receivedQty: number,
    remark?: string,
  ): Promise<ReturnReceipt> {
    const receipt = await this.returnReceiptRepo.findOne({
      where: { id: receiptId },
    });
    if (!receipt) throw new NotFoundException('退货入库单不存在');
    if (receipt.status !== 'IN_TRANSIT' && receipt.status !== 'CREATED') {
      throw new BadRequestException(
        `入库单状态不允许收货: ${receipt.status}`,
      );
    }
    if (receivedQty <= 0 || receivedQty > receipt.declaredQty) {
      throw new BadRequestException(
        `实收数量必须在 1 ~ ${receipt.declaredQty} 之间`,
      );
    }

    receipt.receivedQty = receivedQty;
    receipt.receivedAt = new Date();
    receipt.status = 'RECEIVED';
    receipt.remark = remark ?? receipt.remark;
    receipt.inspectorId = operatorId;
    const saved = await this.returnReceiptRepo.save(receipt);
    const afterSale = await this.afterSaleRepo.findOne({
      where: { id: receipt.afterSaleId },
    });
    if (afterSale) await this.emitStatusChanged(afterSale, remark);
    return saved;
  }

  /**
   * 质检（入库单 RECEIVED → QUALIFIED / REJECTED）。
   *
   * 质检合格数量会回补库存（仅合格品可再销售）。
   * 退货退款类型在质检合格后触发退款；换货类型触发换出发货。
   */
  async inspectReturn(
    receiptId: string,
    inspectorId: string,
    dto: { qualifiedQty: number; remark?: string; detail?: any[] },
  ): Promise<ReturnReceipt> {
    const receipt = await this.returnReceiptRepo.findOne({
      where: { id: receiptId },
    });
    if (!receipt) throw new NotFoundException('退货入库单不存在');
    if (receipt.status !== 'RECEIVED') {
      throw new BadRequestException(
        `入库单状态不允许质检: ${receipt.status}`,
      );
    }
    if (dto.qualifiedQty < 0 || dto.qualifiedQty > receipt.receivedQty) {
      throw new BadRequestException(
        `质检合格数量必须在 0 ~ ${receipt.receivedQty} 之间`,
      );
    }

    receipt.qualifiedQty = dto.qualifiedQty;
    receipt.unqualifiedQty = receipt.receivedQty - dto.qualifiedQty;
    receipt.inspectorId = inspectorId;
    receipt.qualifiedAt = new Date();
    receipt.remark = dto.remark ?? receipt.remark;
    receipt.qualityDetail = dto.detail ? JSON.stringify(dto.detail) : null;
    receipt.qualityStatus =
      receipt.qualifiedQty === receipt.receivedQty
        ? 'PASSED'
        : receipt.qualifiedQty > 0
          ? 'PARTIAL'
          : 'FAILED';

    // 合格品回补库存（幂等：已回补则跳过）
    if (receipt.qualifiedQty > 0 && !receipt.stockRestored && receipt.warehouseId) {
      await this.inventoryService.returnStock(
        receipt.skuId,
        receipt.warehouseId,
        receipt.qualifiedQty,
        receipt.receiptNo,
      );
      receipt.stockRestored = true;
    }

    if (receipt.qualifiedQty === 0) {
      // 全检不合格：拒收入库，售后单转人工处理
      receipt.status = 'REJECTED';
      await this.returnReceiptRepo.save(receipt);
      await this.afterSaleRepo.update(
        { id: receipt.afterSaleId },
        { status: 'REJECTED', auditRemark: '退货质检不合格，已拒收' },
      );
      const rejected = await this.afterSaleRepo.findOne({
        where: { id: receipt.afterSaleId },
      });
      if (rejected) await this.emitStatusChanged(rejected, dto.remark);
      return receipt;
    }

    receipt.status = 'QUALIFIED';
    const saved = await this.returnReceiptRepo.save(receipt);

    // 推进售后单：退货退款触发退款；换货进入换出发货
    await this.settleAfterReturn(saved);

    return saved;
  }

  /**
   * 入库质检后推进售后单（文档 18.4）。
   */
  private async settleAfterReturn(receipt: ReturnReceipt): Promise<void> {
    const afterSale = await this.afterSaleRepo.findOne({
      where: { id: receipt.afterSaleId },
    });
    if (!afterSale) return;
    if (afterSale.status !== 'WAITING_RETURN') return;

    if (afterSale.type === AfterSaleType.RETURN_REFUND) {
      // 退款金额按实际入库合格数量折算
      const ratio =
        receipt.declaredQty > 0
          ? receipt.qualifiedQty / receipt.declaredQty
          : 0;
      const refundAmount = Math.round(Number(afterSale.refundAmount) * ratio);

      const refund = await this.paymentService.applyRefund({
        orderId: afterSale.orderId,
        userId: afterSale.userId,
        amount: refundAmount,
        reason: afterSale.reason ?? undefined,
        afterSaleId: afterSale.id,
      });
      afterSale.refundId = refund.id;
      afterSale.refundAmount = String(refundAmount);
      afterSale.status = 'PROCESSING';
      await this.afterSaleRepo.save(afterSale);

      // 累计已退货数量与已退款金额
      await this.accumulateReturned(afterSale, receipt.qualifiedQty, refundAmount);
      return;
    }

    if (afterSale.type === AfterSaleType.EXCHANGE) {
      // 换货：库存已回补，进入待换出状态，由履约侧创建换出发货单
      afterSale.status = 'EXCHANGING';
      await this.afterSaleRepo.save(afterSale);
      await this.accumulateReturned(afterSale, receipt.qualifiedQty, 0);
    }
  }

  /**
   * 累计订单行的已退货数量与已退款金额（幂等增量）。
   */
  private async accumulateReturned(
    afterSale: AfterSale,
    qty: number,
    refundAmount: number,
  ): Promise<void> {
    const item = await this.itemRepo.findOne({
      where: { id: afterSale.orderItemId },
    });
    if (!item) return;
    item.returnedQty += qty;
    item.refundedAmount = String(
      Number(item.refundedAmount ?? 0) + refundAmount,
    );
    await this.itemRepo.save(item);
  }

  /**
   * 售后单详情（买家端只能看自己的单）。
   */
  async detail(afterSaleId: string, userId: string): Promise<any> {
    const afterSale = await this.afterSaleRepo.findOne({
      where: { id: afterSaleId },
    });
    if (!afterSale) throw new NotFoundException('售后单不存在');
    if (afterSale.userId !== userId) {
      throw new NotFoundException('售后单不存在');
    }
    const order = await this.orderRepo.findOne({
      where: { id: afterSale.orderId },
    });
    const item = await this.itemRepo.findOne({
      where: { id: afterSale.orderItemId },
    });
    const receipt = await this.findReceiptByAfterSale(afterSaleId);
    return {
      id: afterSale.id,
      afterSaleNo: afterSale.afterSaleNo,
      orderId: afterSale.orderId,
      orderNo: order?.orderNo ?? null,
      orderItemId: afterSale.orderItemId,
      productName: item?.productName ?? null,
      skuName: item?.skuName ?? null,
      type: afterSale.type,
      quantity: afterSale.quantity,
      refundAmount: Number(afterSale.refundAmount) / 100,
      status: afterSale.status,
      reason: afterSale.reason,
      evidence: afterSale.evidence ? JSON.parse(afterSale.evidence) : null,
      auditRemark: afterSale.auditRemark,
      refundId: afterSale.refundId,
      auditedAt: afterSale.auditedAt,
      returnReceipt: receipt
        ? {
            id: receipt.id,
            receiptNo: receipt.receiptNo,
            status: receipt.status,
            qualityStatus: receipt.qualityStatus,
            declaredQty: receipt.declaredQty,
            receivedQty: receipt.receivedQty,
            qualifiedQty: receipt.qualifiedQty,
            returnTrackingNo: receipt.returnTrackingNo,
            receivedAt: receipt.receivedAt,
            qualifiedAt: receipt.qualifiedAt,
          }
        : null,
      createdAt: afterSale.createdAt,
    };
  }

  /**
   * 买家撤销售后申请（仅未审核的申请可撤销）。
   */
  async cancel(afterSaleId: string, userId: string): Promise<AfterSale> {
    const afterSale = await this.afterSaleRepo.findOne({
      where: { id: afterSaleId },
    });
    if (!afterSale) throw new NotFoundException('售后单不存在');
    if (afterSale.userId !== userId) {
      throw new BadRequestException('无权撤销该售后申请');
    }
    if (afterSale.status !== 'APPLIED') {
      throw new BadRequestException(
        `售后单已处理，无法撤销: ${afterSale.status}`,
      );
    }
    afterSale.status = 'CANCELLED';
    afterSale.auditRemark = '买家主动撤销';
    return this.afterSaleRepo.save(afterSale);
  }

  async list(params: {
    tenantId: string;
    userId?: string;
    status?: string;
    type?: string;
    page?: number;
    pageSize?: number;
    /** 数据权限主体（文档 4.2） */
    scope?: DataScopeUser | null;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.afterSaleRepo
      .createQueryBuilder('a')
      .where('a.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.userId) {
      qb.andWhere('a.userId = :userId', { userId: params.userId });
    }
    if (params.status) {
      qb.andWhere('a.status = :status', { status: params.status });
    }
    if (params.type) {
      qb.andWhere('a.type = :type', { type: params.type });
    }
    if (params.scope) {
      await this.dataScopeService.apply(qb, 'a', params.scope, {
        userColumn: 'userId',
        orgColumn: null,
      });
    }
    const [list, total] = await qb
      .orderBy('a.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((a) => ({
        id: a.id,
        afterSaleNo: a.afterSaleNo,
        orderId: a.orderId,
        orderItemId: a.orderItemId,
        type: a.type,
        quantity: a.quantity,
        refundAmount: Number(a.refundAmount) / 100,
        status: a.status,
        reason: a.reason,
        auditRemark: a.auditRemark,
        refundId: a.refundId,
        createdAt: a.createdAt,
      })),
      total,
    };
  }

  // ------------------------------------------------------------ 退货入库单

  async listReturnReceipts(params: {
    tenantId: string;
    afterSaleId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.returnReceiptRepo
      .createQueryBuilder('r')
      .where('r.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.afterSaleId) {
      qb.andWhere('r.afterSaleId = :afterSaleId', { afterSaleId: params.afterSaleId });
    }
    if (params.status) {
      qb.andWhere('r.status = :status', { status: params.status });
    }
    const [list, total] = await qb
      .orderBy('r.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((r) => ({
        id: r.id,
        receiptNo: r.receiptNo,
        afterSaleId: r.afterSaleId,
        orderId: r.orderId,
        orderItemId: r.orderItemId,
        skuId: r.skuId,
        warehouseId: r.warehouseId,
        declaredQty: r.declaredQty,
        receivedQty: r.receivedQty,
        qualifiedQty: r.qualifiedQty,
        unqualifiedQty: r.unqualifiedQty,
        qualityStatus: r.qualityStatus,
        status: r.status,
        stockRestored: r.stockRestored,
        returnTrackingNo: r.returnTrackingNo,
        returnLogisticsName: r.returnLogisticsName,
        receivedAt: r.receivedAt,
        qualifiedAt: r.qualifiedAt,
        remark: r.remark,
        createdAt: r.createdAt,
      })),
      total,
    };
  }

  private async findReceiptByAfterSale(
    afterSaleId: string,
  ): Promise<ReturnReceipt | null> {
    return this.returnReceiptRepo.findOne({ where: { afterSaleId } });
  }

  private async getReceiptByAfterSale(
    afterSaleId: string,
  ): Promise<ReturnReceipt> {
    const receipt = await this.findReceiptByAfterSale(afterSaleId);
    if (!receipt) throw new NotFoundException('退货入库单不存在');
    return receipt;
  }
}
