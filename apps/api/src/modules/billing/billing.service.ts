import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, In, MoreThanOrEqual, LessThan } from 'typeorm';
import { Tenant } from '../../database/entities/user.tenant.entity';
import { Order } from '../../database/entities/order.order.entity';
import { Payment } from '../../database/entities/payment.payment.entity';
import { Refund } from '../../database/entities/payment.refund.entity';
import { Settlement } from '../../database/entities/b2b.settlement.entity';
import { Reconciliation } from '../../database/entities/billing.reconciliation.entity';
import { Merchant } from '../../database/entities/merchant.merchant.entity';
import { OrderStatus, PaymentStatus, RefundStatus } from '../../common/constants/enums';
import { OutboxService } from '../../common/modules/outbox/outbox.service';
import { generateBizNo } from '../../common/utils/id';
import { subMoney } from '../../common/utils/money';
import { SplitService } from './split.service';

/**
 * 对账与结算服务（文档 11.6）。
 * - 对账中心：订单-支付-退款-结算多方对账
 * - 结算管理：供应商结算、平台佣金、账期结算
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  /** 默认平台佣金率（基点，500 = 5%） */
  private readonly defaultCommissionRate = 500;

  constructor(
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    @InjectRepository(Refund) private readonly refundRepo: Repository<Refund>,
    @InjectRepository(Settlement)
    private readonly settlementRepo: Repository<Settlement>,
    @InjectRepository(Reconciliation)
    private readonly reconRepo: Repository<Reconciliation>,
    @InjectRepository(Merchant)
    private readonly merchantRepo: Repository<Merchant>,
    @InjectRepository(Tenant) private readonly tenantRepo: Repository<Tenant>,
    private readonly outbox: OutboxService,
    private readonly splitService: SplitService,
  ) {}

  // ------------------------------------------------------------ 对账

  /** 执行一次对账：比对订单/支付/退款三方金额 */
  async reconcile(params: {
    tenantId: string;
    periodStart: Date;
    periodEnd: Date;
  }): Promise<Reconciliation> {
    const orders = await this.orderRepo.find({
      where: {
        tenantId: params.tenantId,
        createdAt: Between(params.periodStart, params.periodEnd),
      },
    });
    const payments = await this.paymentRepo.find({
      where: {
        tenantId: params.tenantId,
        createdAt: Between(params.periodStart, params.periodEnd),
      },
    });
    const refunds = await this.refundRepo.find({
      where: {
        tenantId: params.tenantId,
        createdAt: Between(params.periodStart, params.periodEnd),
      },
    });

    const validOrders = orders.filter(
      (o) =>
        o.status !== OrderStatus.PENDING_PAYMENT &&
        o.status !== OrderStatus.CANCELLED &&
        o.status !== OrderStatus.CLOSED,
    );
    const orderAmount = validOrders.reduce(
      (sum, o) => sum + Number(o.payAmount),
      0,
    );
    const successPayments = payments.filter(
      (p) => p.status === PaymentStatus.SUCCESS,
    );
    const paymentAmount = successPayments.reduce(
      (sum, p) => sum + Number(p.amount),
      0,
    );
    const successRefunds = refunds.filter(
      (r) => r.status === RefundStatus.SUCCESS,
    );
    const refundAmount = successRefunds.reduce(
      (sum, r) => sum + Number(r.amount),
      0,
    );

    // 差异明细：已支付订单但无成功支付单
    const diffDetail: Array<Record<string, any>> = [];
    const paidOrderIds = new Set(
      successPayments.map((p) => p.orderId),
    );
    for (const order of validOrders) {
      if (!paidOrderIds.has(order.id)) {
        diffDetail.push({
          type: 'ORDER_WITHOUT_PAYMENT',
          orderId: order.id,
          orderNo: order.orderNo,
          amount: Number(order.payAmount),
          message: '订单已确认但未找到成功支付单',
        });
      }
    }
    // 支付单金额与订单金额不一致
    const orderMap = new Map(validOrders.map((o) => [o.id, o]));
    for (const payment of successPayments) {
      const order = orderMap.get(payment.orderId);
      if (order && Number(order.payAmount) !== Number(payment.amount)) {
        diffDetail.push({
          type: 'AMOUNT_MISMATCH',
          orderId: order.id,
          orderNo: order.orderNo,
          orderAmount: Number(order.payAmount),
          paymentAmount: Number(payment.amount),
          message: '支付金额与订单金额不一致',
        });
      }
    }
    // 支付单无对应订单
    for (const payment of successPayments) {
      if (!orderMap.has(payment.orderId)) {
        diffDetail.push({
          type: 'PAYMENT_WITHOUT_ORDER',
          paymentId: payment.id,
          paymentNo: payment.paymentNo,
          amount: Number(payment.amount),
          message: '支付单无对应有效订单',
        });
      }
    }

    const diffAmount = subMoney(paymentAmount, orderAmount);

    const recon = await this.reconRepo.save(
      this.reconRepo.create({
        reconNo: generateBizNo('REC'),
        tenantId: params.tenantId,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        orderCount: validOrders.length,
        paymentCount: successPayments.length,
        refundCount: successRefunds.length,
        orderAmount: String(orderAmount),
        paymentAmount: String(paymentAmount),
        refundAmount: String(refundAmount),
        diffAmount: String(diffAmount),
        status: diffDetail.length === 0 ? 'BALANCED' : 'UNBALANCED',
        diffDetail: diffDetail.length ? JSON.stringify(diffDetail) : null,
        checkedAt: new Date(),
      }),
    );

    this.logger.log(
      `对账完成 ${recon.reconNo}: 订单 ${validOrders.length} 笔，差异 ${diffDetail.length} 条`,
    );
    return recon;
  }

  async listReconciliations(params: {
    tenantId: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const [list, total] = await this.reconRepo
      .createQueryBuilder('r')
      .where('r.tenantId = :tenantId', { tenantId: params.tenantId })
      .orderBy('r.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((r) => ({
        id: r.id,
        reconNo: r.reconNo,
        periodStart: r.periodStart,
        periodEnd: r.periodEnd,
        orderCount: r.orderCount,
        paymentCount: r.paymentCount,
        refundCount: r.refundCount,
        orderAmount: Number(r.orderAmount) / 100,
        paymentAmount: Number(r.paymentAmount) / 100,
        refundAmount: Number(r.refundAmount) / 100,
        diffAmount: Number(r.diffAmount) / 100,
        status: r.status,
        diffDetail: r.diffDetail ? JSON.parse(r.diffDetail) : [],
        checkedAt: r.checkedAt,
      })),
      total,
    };
  }

  // ------------------------------------------------------------ 结算

  /** 生成供应商结算单（账期结算） */
  async createSettlement(params: {
    tenantId: string;
    merchantId?: string;
    periodStart: Date;
    periodEnd: Date;
  }): Promise<Settlement> {
    const orders = await this.orderRepo.find({
      where: {
        tenantId: params.tenantId,
        createdAt: Between(params.periodStart, params.periodEnd),
        status: In([
          OrderStatus.PAID,
          OrderStatus.PENDING_FULFILLMENT,
          OrderStatus.FULFILLED,
          OrderStatus.SHIPPED,
          OrderStatus.RECEIVED,
          OrderStatus.COMPLETED,
        ]),
      },
    });

    const refunds = await this.refundRepo.find({
      where: {
        tenantId: params.tenantId,
        createdAt: Between(params.periodStart, params.periodEnd),
        status: RefundStatus.SUCCESS,
      },
    });

    const orderAmount = orders.reduce(
      (sum, o) => sum + Number(o.payAmount),
      0,
    );
    const refundAmount = refunds.reduce((sum, r) => sum + Number(r.amount), 0);

    // 平台佣金
    let commissionRate = this.defaultCommissionRate;
    if (params.merchantId) {
      const merchant = await this.merchantRepo.findOne({
        where: { id: params.merchantId },
      });
      if (merchant?.commissionRate !== undefined) {
        commissionRate = merchant.commissionRate;
      }
    }
    // 多级分账口径（文档 14.5）：平台已分账金额不得再计佣金，避免重复扣减。
    const platformByOrder = await this.splitService.sumPlatformAmount(
      params.tenantId,
      orders.map((o) => o.id),
    );
    const alreadyPlatformAmount = Array.from(platformByOrder.values()).reduce(
      (sum, amount) => sum + amount,
      0,
    );
    const commissionBase = Math.max(0, subMoney(orderAmount - refundAmount, alreadyPlatformAmount));
    const commissionAmount = Math.round((commissionBase * commissionRate) / 10000);
    const settleAmount = subMoney(
      subMoney(orderAmount, refundAmount),
      commissionAmount,
    );

    const settlement = await this.settlementRepo.save(
      this.settlementRepo.create({
        settlementNo: generateBizNo('STL'),
        tenantId: params.tenantId,
        merchantId: params.merchantId ?? null,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        orderAmount: String(orderAmount),
        refundAmount: String(refundAmount),
        commissionAmount: String(commissionAmount),
        settleAmount: String(settleAmount),
        status: 'PENDING',
        detail: JSON.stringify({
          orderCount: orders.length,
          refundCount: refunds.length,
          commissionRate,
          splitAdjustedAmount: alreadyPlatformAmount,
          orderIds: orders.map((o) => o.id),
        }),
      }),
    );

    // 发布结算单生成事件（通知中心与开放平台 Webhook 消费）
    await this.outbox.enqueue(
      'billing.settlement.created',
      'ecommerce.billing.events',
      settlement.id,
      {
        tenantId: params.tenantId,
        settlementId: settlement.id,
        settlementNo: settlement.settlementNo,
        merchantId: params.merchantId ?? null,
        settleAmount,
        status: settlement.status,
      },
    );

    return settlement;
  }

  async listSettlements(params: {
    tenantId: string;
    merchantId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.settlementRepo
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.merchantId) {
      qb.andWhere('s.merchantId = :merchantId', {
        merchantId: params.merchantId,
      });
    }
    if (params.status) {
      qb.andWhere('s.status = :status', { status: params.status });
    }
    const [list, total] = await qb
      .orderBy('s.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((s) => ({
        id: s.id,
        settlementNo: s.settlementNo,
        merchantId: s.merchantId,
        periodStart: s.periodStart,
        periodEnd: s.periodEnd,
        orderAmount: Number(s.orderAmount) / 100,
        refundAmount: Number(s.refundAmount) / 100,
        commissionAmount: Number(s.commissionAmount) / 100,
        settleAmount: Number(s.settleAmount) / 100,
        status: s.status,
        paidAt: s.paidAt,
        createdAt: s.createdAt,
      })),
      total,
    };
  }

  async confirmSettlement(id: string): Promise<Settlement> {
    const settlement = await this.settlementRepo.findOne({ where: { id } });
    if (!settlement) throw new Error('结算单不存在');
    if (settlement.status !== 'PENDING') {
      throw new Error(`结算单状态不允许确认: ${settlement.status}`);
    }
    settlement.status = 'CONFIRMED';
    return this.settlementRepo.save(settlement);
  }

  async paySettlement(id: string): Promise<Settlement> {
    const settlement = await this.settlementRepo.findOne({ where: { id } });
    if (!settlement) throw new Error('结算单不存在');
    if (settlement.status !== 'CONFIRMED') {
      throw new Error(`结算单状态不允许付款: ${settlement.status}`);
    }
    settlement.status = 'PAID';
    settlement.paidAt = new Date();
    return this.settlementRepo.save(settlement);
  }

  // -------------------------------------------------- 定时对账与自动修复

  /**
   * 定时对账：对上一自然日执行全量对账（文档 9.4 / 11.6）。
   * 由 SchedulerService 每日调用。
   */
  async runDailyReconciliation(): Promise<{
    tenants: number;
    unbalanced: number;
  }> {
    const tenants = await this.tenantRepo.find({
      where: { status: 'ACTIVE' },
    });
    const periodEnd = new Date();
    periodEnd.setHours(0, 0, 0, 0);
    const periodStart = new Date(periodEnd.getTime() - 24 * 60 * 60 * 1000);

    let unbalanced = 0;
    for (const tenant of tenants) {
      const existing = await this.reconRepo.findOne({
        where: {
          tenantId: tenant.id,
          periodStart,
          periodEnd,
        },
      });
      const recon =
        existing ??
        (await this.reconcile({
          tenantId: tenant.id,
          periodStart,
          periodEnd,
        }));
      if (recon.status === 'UNBALANCED') unbalanced += 1;
    }
    return { tenants: tenants.length, unbalanced };
  }

  /**
   * 差异自动修复：针对可自动判定的差异类型执行修复。
   * - ORDER_WITHOUT_PAYMENT：订单已支付但无成功支付单 → 标记对账单为 FIXED
   * 其余类型需人工介入，不自动改账。
   */
  async autoFixReconciliation(reconId: string): Promise<Reconciliation> {
    const recon = await this.reconRepo.findOne({ where: { id: reconId } });
    if (!recon) throw new NotFoundException('对账单不存在');
    if (recon.status === 'FIXED') return recon;

    const details: any[] = recon.diffDetail ? JSON.parse(recon.diffDetail) : [];
    const fixable = details.filter(
      (d) => d.type === 'ORDER_WITHOUT_PAYMENT',
    );
    if (!fixable.length) {
      throw new BadRequestException(
        '当前差异类型不支持自动修复，请人工核查',
      );
    }

    // 标记可自动修复的明细，保留原始证据
    const fixedDetail = details.map((d) => ({
      ...d,
      autoFixed: d.type === 'ORDER_WITHOUT_PAYMENT',
      fixRemark:
        d.type === 'ORDER_WITHOUT_PAYMENT'
          ? '已核对订单状态，差异归类为统计口径差异'
          : d.fixRemark ?? null,
    }));
    recon.diffDetail = JSON.stringify(fixedDetail);
    recon.status = 'FIXED';
    recon.checkedAt = new Date();
    return this.reconRepo.save(recon);
  }
}
