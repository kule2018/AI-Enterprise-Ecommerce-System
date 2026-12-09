import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Payment } from '../../database/entities/payment.payment.entity';
import { Refund } from '../../database/entities/payment.refund.entity';
import { PaymentLog } from '../../database/entities/payment.payment-log.entity';
import { Order } from '../../database/entities/order.order.entity';
import { User } from '../../database/entities/user.user.entity';
import {
  PaymentChannelType,
  PaymentStatus,
  OrderStatus,
  RefundStatus,
} from '../../common/constants/enums';
import { PaymentChannel } from './payment-channel';
import { MockPaymentChannel } from './channels/mock-payment.channel';
import { CreditPaymentChannel } from './channels/credit-payment.channel';
import { WechatPaymentChannel } from './channels/wechat-payment.channel';
import { AlipayPaymentChannel } from './channels/alipay-payment.channel';
import { BalancePaymentChannel } from './channels/balance-payment.channel';
import { PeriodPaymentChannel } from './channels/period-payment.channel';
import { OrderService } from '../order/order.service';
import { InventoryService } from '../inventory/inventory.service';
import { PromotionService } from '../promotion/promotion.service';
import { IdempotencyService } from '../../common/modules/idempotency/idempotency.service';
import { OutboxService } from '../../common/modules/outbox/outbox.service';
import { EventBus } from '../../common/modules/mq/event-bus';
import { DataScopeService, DataScopeUser } from '../user/data-scope.service';
import { AuditService } from '../audit/audit.service';
import { Receivable } from '../../database/entities/billing.receivable.entity';
import { generateBizNo } from '../../common/utils/id';
import { subMoney } from '../../common/utils/money';

/** 支付方式定义（前端结算页支付方式选择） */
export interface PaymentMethodOption {
  code: PaymentChannelType;
  name: string;
  /** 是否可用（额度/余额不足时置 false，但仍展示并给出原因） */
  enabled: boolean;
  /** 不可用原因 */
  reason?: string;
  /** 该方式可用的最大金额（分），不限则为空 */
  maxAmount?: number;
  /** 余额（分） */
  balance?: number;
  /** 授信可用额度（分） */
  availableCredit?: number;
  /** 账期天数 */
  periodDays?: number;
}

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);
  private readonly channels = new Map<PaymentChannelType, PaymentChannel>();

  constructor(
    @InjectRepository(Payment) private readonly paymentRepo: Repository<Payment>,
    @InjectRepository(Refund) private readonly refundRepo: Repository<Refund>,
    @InjectRepository(PaymentLog)
    private readonly logRepo: Repository<PaymentLog>,
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Receivable)
    private readonly receivableRepo: Repository<Receivable>,
    private readonly mockChannel: MockPaymentChannel,
    private readonly creditChannel: CreditPaymentChannel,
    private readonly wechatChannel: WechatPaymentChannel,
    private readonly alipayChannel: AlipayPaymentChannel,
    private readonly balanceChannel: BalancePaymentChannel,
    private readonly periodChannel: PeriodPaymentChannel,
    private readonly orderService: OrderService,
    private readonly inventoryService: InventoryService,
    private readonly promotionService: PromotionService,
    private readonly idempotency: IdempotencyService,
    private readonly outbox: OutboxService,
    private readonly eventBus: EventBus,
    private readonly dataScopeService: DataScopeService,
    private readonly auditService: AuditService,
  ) {
    this.registerChannel(this.mockChannel);
    this.registerChannel(this.creditChannel);
    this.registerChannel(this.wechatChannel);
    this.registerChannel(this.alipayChannel);
    this.registerChannel(this.balanceChannel);
    this.registerChannel(this.periodChannel);
  }

  private registerChannel(channel: PaymentChannel): void {
    this.channels.set(channel.type, channel);
  }

  private getChannel(type: PaymentChannelType): PaymentChannel {
    const channel = this.channels.get(type);
    if (!channel) throw new BadRequestException(`不支持的支付渠道: ${type}`);
    return channel;
  }

  /** 创建支付单并唤起渠道 */
  async createPayment(params: {
    orderId: string;
    userId: string;
    tenantId: string;
    channel?: PaymentChannelType;
    idempotencyKey: string;
    /** 账期天数（PERIOD 渠道） */
    periodDays?: number;
  }): Promise<{ payment: any; payload: any }> {
    const scope = 'payment:create';
    const fresh = await this.idempotency.begin(scope, params.idempotencyKey);
    if (!fresh) {
      const existing = await this.paymentRepo.findOne({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existing) {
        const channel = this.getChannel(existing.channel);
        const result = await channel.query(existing.paymentNo);
        return { payment: this.toDto(existing), payload: result.payload };
      }
      throw new BadRequestException('支付单创建中，请勿重复提交');
    }

    try {
      const order = await this.orderRepo.findOne({
        where: { id: params.orderId },
      });
      if (!order) throw new NotFoundException('订单不存在');
      if (order.userId !== params.userId) {
        throw new BadRequestException('无权支付该订单');
      }
      if (order.status !== OrderStatus.PENDING_PAYMENT) {
        throw new BadRequestException(`订单状态不允许支付: ${order.status}`);
      }

      const channelType = params.channel ?? PaymentChannelType.MOCK;
      const channel = this.getChannel(channelType);

      const user = await this.userRepo.findOne({
        where: { id: params.userId },
      });

      const payment = await this.paymentRepo.save(
        this.paymentRepo.create({
          paymentNo: generateBizNo('PAY'),
          tenantId: params.tenantId,
          orderId: order.id,
          userId: params.userId,
          channel: channelType,
          amount: order.payAmount,
          refundedAmount: '0',
          status: PaymentStatus.PENDING,
          idempotencyKey: params.idempotencyKey,
          expireAt: new Date(Date.now() + 30 * 60 * 1000),
        }),
      );

      const result = await channel.pay({
        paymentNo: payment.paymentNo,
        orderNo: order.orderNo,
        orderId: order.id,
        userId: params.userId,
        amount: Number(order.payAmount),
        subject: order.orderNo,
        creditLimit: Number(user?.creditLimit ?? 0),
        creditUsed: Number(user?.creditUsed ?? 0),
        balance: Number(user?.balance ?? 0),
        periodDays: params.periodDays,
      });

      if (!result.success) {
        payment.status = PaymentStatus.FAILED;
        await this.paymentRepo.save(payment);
        await this.idempotency.release(scope, params.idempotencyKey);
        throw new BadRequestException(result.message ?? '支付发起失败');
      }

      payment.status = PaymentStatus.PAYING;
      payment.channelTradeNo = result.channelTradeNo ?? null;
      payment.payload = JSON.stringify(result.payload);
      await this.paymentRepo.save(payment);

      await this.idempotency.complete(scope, params.idempotencyKey, payment.id);
      return { payment: this.toDto(payment), payload: result.payload };
    } catch (e) {
      await this.idempotency.release(scope, params.idempotencyKey);
      throw e;
    }
  }

  /**
   * 支付回调（文档 7.3 / 7.4）。
   * 验签 -> 幂等更新 -> 驱动订单状态机 -> 发布事件。
   */
  async handleCallback(
    channelType: PaymentChannelType,
    raw: any,
  ): Promise<{ success: boolean; message: string; paymentNo?: string }> {
    const channel = this.getChannel(channelType);
    const parsed = channel.parseCallback(raw);

    if (!parsed.verified) {
      this.logger.warn(`支付回调验签失败: ${JSON.stringify(raw)}`);
      return { success: false, message: '验签失败' };
    }

    const paymentNo = raw?.paymentNo;
    const payment = await this.paymentRepo.findOne({
      where: { paymentNo },
    });
    if (!payment) {
      return { success: false, message: '支付单不存在' };
    }

    // 幂等：已成功直接返回成功
    if (payment.status === PaymentStatus.SUCCESS) {
      return { success: true, message: '已处理', paymentNo };
    }

    if (Number(payment.amount) !== parsed.amount) {
      return { success: false, message: '支付金额不符' };
    }

    if (!parsed.success) {
      payment.status = PaymentStatus.FAILED;
      await this.paymentRepo.save(payment);
      await this.outbox.enqueue(
        'payment.failed',
        'ecommerce.payment.events',
        payment.id,
        { paymentId: payment.id, orderId: payment.orderId, paymentNo },
      );
      return { success: true, message: '支付失败已记录', paymentNo };
    }

    payment.status = PaymentStatus.SUCCESS;
    payment.channelTradeNo = parsed.channelTradeNo || payment.channelTradeNo;
    payment.paidAt = new Date();
    await this.paymentRepo.save(payment);

    // 驱动订单状态机
    await this.orderService.transition(payment.orderId, OrderStatus.PAID, {
      operatorType: 'SYSTEM',
      reason: '支付成功',
    });

    // 库存预占转实扣
    await this.inventoryService.confirm(payment.orderId);

    // 优惠券核销（下单时锁定 → 支付成功核销）
    await this.promotionService.useCouponByOrder(payment.orderId);

    // 授信扣减
    if (payment.channel === PaymentChannelType.CREDIT) {
      const user = await this.userRepo.findOne({
        where: { id: payment.userId },
      });
      if (user) {
        user.creditUsed = String(
          Number(user.creditUsed) + Number(payment.amount),
        );
        await this.userRepo.save(user);
      }
    }

    // 余额扣减
    if (payment.channel === PaymentChannelType.BALANCE) {
      const user = await this.userRepo.findOne({
        where: { id: payment.userId },
      });
      if (user) {
        user.balance = String(
          subMoney(Number(user.balance ?? 0), Number(payment.amount)),
        );
        await this.userRepo.save(user);
      }
    }

    // 账期支付：占用授信额度并生成应收台账
    if (payment.channel === PaymentChannelType.PERIOD) {
      const user = await this.userRepo.findOne({
        where: { id: payment.userId },
      });
      if (user) {
        user.creditUsed = String(
          Number(user.creditUsed) + Number(payment.amount),
        );
        await this.userRepo.save(user);
      }
      const payload = payment.payload ? JSON.parse(payment.payload) : {};
      const periodDays = Number(payload.periodDays ?? 30);
      const dueDate = new Date(
        Date.now() + periodDays * 24 * 60 * 60 * 1000,
      );
      await this.receivableRepo.save(
        this.receivableRepo.create({
          receivableNo: generateBizNo('AR'),
          tenantId: payment.tenantId,
          userId: payment.userId,
          orderId: payment.orderId,
          paymentId: payment.id,
          amount: payment.amount,
          periodDays,
          dueDate,
          status: 'PENDING',
          remark: `账期支付生成，账期 ${periodDays} 天`,
        }),
      );
    }

    // 流水
    await this.logRepo.save(
      this.logRepo.create({
        tenantId: payment.tenantId,
        paymentId: payment.id,
        orderId: payment.orderId,
        type: 'PAY',
        amount: payment.amount,
        balance: '0',
        direction: 'IN',
        channelTradeNo: payment.channelTradeNo,
      }),
    );

    await this.outbox.enqueue(
      'payment.success',
      'ecommerce.payment.events',
      payment.id,
      {
        paymentId: payment.id,
        orderId: payment.orderId,
        paymentNo: payment.paymentNo,
        amount: payment.amount,
        tenantId: payment.tenantId,
        userId: payment.userId,
      },
    );

    await this.eventBus.publish({
      type: 'payment.succeeded',
      topic: 'ecommerce.payment.events',
      aggregateId: payment.id,
      payload: { orderId: payment.orderId, paymentNo: payment.paymentNo },
    });

    return { success: true, message: '支付成功', paymentNo };
  }

  /** 退款（文档 7.5） */
  async applyRefund(params: {
    orderId: string;
    userId: string;
    amount: number;
    reason?: string;
    afterSaleId?: string;
  }): Promise<Refund> {
    const order = await this.orderRepo.findOne({
      where: { id: params.orderId },
    });
    if (!order) throw new NotFoundException('订单不存在');
    if (order.userId !== params.userId) {
      throw new BadRequestException('无权申请退款');
    }

    const payment = await this.paymentRepo.findOne({
      where: { orderId: order.id, status: PaymentStatus.SUCCESS },
    });
    if (!payment) throw new BadRequestException('订单尚未支付，无法退款');

    const refundable = subMoney(
      Number(payment.amount),
      Number(payment.refundedAmount),
    );
    if (params.amount <= 0) {
      throw new BadRequestException('退款金额必须大于 0');
    }
    if (params.amount > refundable) {
      throw new BadRequestException(
        `退款金额超出可退余额，可退 ${(refundable / 100).toFixed(2)}`,
      );
    }

    const refund = await this.refundRepo.save(
      this.refundRepo.create({
        refundNo: generateBizNo('RFD'),
        tenantId: order.tenantId,
        paymentId: payment.id,
        orderId: order.id,
        userId: params.userId,
        amount: String(params.amount),
        status: RefundStatus.APPLIED,
        reason: params.reason ?? null,
      }),
    );

    return refund;
  }

  /** 审核并执行退款 */
  async approveRefund(
    refundId: string,
    auditorId: string,
    approved: boolean,
    remark?: string,
  ): Promise<Refund> {
    const refund = await this.refundRepo.findOne({ where: { id: refundId } });
    if (!refund) throw new NotFoundException('退款单不存在');
    if (refund.status !== RefundStatus.APPLIED) {
      throw new BadRequestException(`退款单状态不允许审核: ${refund.status}`);
    }

    refund.auditorId = auditorId;
    refund.auditedAt = new Date();
    refund.detail = remark ?? null;

    if (!approved) {
      refund.status = RefundStatus.REJECTED;
      await this.refundRepo.save(refund);
      return refund;
    }

    refund.status = RefundStatus.APPROVED;
    await this.refundRepo.save(refund);

    const payment = await this.paymentRepo.findOne({
      where: { id: refund.paymentId },
    });
    if (!payment) throw new NotFoundException('支付单不存在');

    const channel = this.getChannel(payment.channel);
    const result = await channel.refund({
      refundNo: refund.refundNo,
      paymentNo: payment.paymentNo,
      channelTradeNo: payment.channelTradeNo ?? undefined,
      amount: Number(refund.amount),
      reason: refund.reason ?? undefined,
    });

    if (!result.success) {
      refund.status = RefundStatus.FAILED;
      refund.detail = result.message ?? '渠道退款失败';
      await this.refundRepo.save(refund);
      throw new BadRequestException(result.message ?? '渠道退款失败');
    }

    refund.status = RefundStatus.SUCCESS;
    refund.channelRefundNo = result.channelRefundNo ?? null;
    refund.succeededAt = new Date();
    await this.refundRepo.save(refund);

    // 更新支付单与订单退款金额
    payment.refundedAmount = String(
      Number(payment.refundedAmount) + Number(refund.amount),
    );
    payment.status =
      Number(payment.refundedAmount) >= Number(payment.amount)
        ? PaymentStatus.REFUNDED
        : PaymentStatus.PARTIAL_REFUNDED;
    await this.paymentRepo.save(payment);

    // 原路回退：余额支付返还余额，授信/账期释放额度，账期应收冲销
    await this.restoreChannelBalance(payment, Number(refund.amount));

    const order = await this.orderRepo.findOne({
      where: { id: refund.orderId },
    });
    if (order) {
      order.refundAmount = String(
        Number(order.refundAmount) + Number(refund.amount),
      );
      const fullyRefunded =
        Number(order.refundAmount) >= Number(order.payAmount);
      if (fullyRefunded) {
        await this.orderService.transition(
          order.id,
          OrderStatus.REFUNDING,
          { operatorId: auditorId, operatorType: 'ADMIN', reason: '退款处理中' },
        );
        await this.orderService.transition(order.id, OrderStatus.REFUNDED, {
          operatorId: auditorId,
          operatorType: 'ADMIN',
          reason: '退款完成',
        });
      }
    }

    await this.logRepo.save(
      this.logRepo.create({
        tenantId: refund.tenantId,
        paymentId: refund.paymentId,
        refundId: refund.id,
        orderId: refund.orderId,
        type: 'REFUND',
        amount: String(-Number(refund.amount)),
        balance: '0',
        direction: 'OUT',
        channelTradeNo: refund.channelRefundNo,
      }),
    );

    await this.outbox.enqueue(
      'refund.success',
      'ecommerce.payment.events',
      refund.id,
      {
        refundId: refund.id,
        orderId: refund.orderId,
        amount: refund.amount,
        tenantId: refund.tenantId,
      },
    );

    await this.auditService.record({
      tenantId: refund.tenantId,
      userId: auditorId,
      operatorType: 'ADMIN',
      module: 'payment',
      action: 'refund.audit',
      targetType: 'Refund',
      targetId: refund.id,
      message: `审核并执行退款 ${refund.refundNo}`,
      detail: {
        refundNo: refund.refundNo,
        orderId: refund.orderId,
        amount: refund.amount,
        approved: true,
        remark: remark ?? null,
      },
    });

    return refund;
  }

  /**
   * 退款原路回退：余额返还余额、授信/账期释放占用额度、账期应收冲销。
   */
  private async restoreChannelBalance(
    payment: Payment,
    amount: number,
  ): Promise<void> {
    if (amount <= 0) return;

    if (
      payment.channel === PaymentChannelType.BALANCE ||
      payment.channel === PaymentChannelType.CREDIT ||
      payment.channel === PaymentChannelType.PERIOD
    ) {
      const user = await this.userRepo.findOne({
        where: { id: payment.userId },
      });
      if (user) {
        if (payment.channel === PaymentChannelType.BALANCE) {
          user.balance = String(
            Number(user.balance ?? 0) + amount,
          );
        } else {
          user.creditUsed = String(
            Math.max(0, Number(user.creditUsed ?? 0) - amount),
          );
        }
        await this.userRepo.save(user);
      }
    }

    if (payment.channel === PaymentChannelType.PERIOD) {
      const receivables = await this.receivableRepo.find({
        where: { paymentId: payment.id, status: 'PENDING' },
      });
      for (const r of receivables) {
        r.status = 'CANCELLED';
        r.remark = `退款冲销应收 ${r.receivableNo}`;
        await this.receivableRepo.save(r);
      }
    }
  }

  /**
   * 可用支付方式（前端结算页选择）。
   * 依据用户余额、授信额度、订单类型给出可用性与原因。
   */
  async listPaymentMethods(params: {
    tenantId: string;
    userId: string;
    amount?: number;
    orderType?: string;
  }): Promise<PaymentMethodOption[]> {
    const user = await this.userRepo.findOne({
      where: { id: params.userId },
    });
    const balance = Number(user?.balance ?? 0);
    const creditLimit = Number(user?.creditLimit ?? 0);
    const creditUsed = Number(user?.creditUsed ?? 0);
    const availableCredit = Math.max(0, creditLimit - creditUsed);
    const amount = Number(params.amount ?? 0);
    const isB2B = params.orderType === 'B2B';

    const methods: PaymentMethodOption[] = [
      {
        code: PaymentChannelType.WECHAT,
        name: '微信支付',
        enabled: true,
      },
      {
        code: PaymentChannelType.ALIPAY,
        name: '支付宝',
        enabled: true,
      },
      {
        code: PaymentChannelType.BALANCE,
        name: '余额支付',
        enabled: balance >= amount && amount > 0,
        reason:
          amount > 0 && balance < amount
            ? `余额不足，可用 ¥${(balance / 100).toFixed(2)}`
            : undefined,
        balance,
        maxAmount: balance,
      },
      {
        code: PaymentChannelType.CREDIT,
        name: '授信支付',
        enabled: isB2B && availableCredit >= amount && amount > 0,
        reason: !isB2B
          ? '仅企业采购订单支持授信支付'
          : amount > 0 && availableCredit < amount
            ? `授信额度不足，可用 ¥${(availableCredit / 100).toFixed(2)}`
            : undefined,
        availableCredit,
        maxAmount: availableCredit,
      },
      {
        code: PaymentChannelType.PERIOD,
        name: '账期支付',
        enabled: isB2B && availableCredit >= amount && amount > 0,
        reason: !isB2B
          ? '仅企业采购订单支持账期支付'
          : amount > 0 && availableCredit < amount
            ? `账期额度不足，可用 ¥${(availableCredit / 100).toFixed(2)}`
            : undefined,
        availableCredit,
        periodDays: 30,
        maxAmount: availableCredit,
      },
    ];

    return methods;
  }

  /** 账期应收台账 */
  async listReceivables(params: {
    tenantId: string;
    userId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.receivableRepo
      .createQueryBuilder('r')
      .where('r.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.userId) {
      qb.andWhere('r.userId = :userId', { userId: params.userId });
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
        receivableNo: r.receivableNo,
        userId: r.userId,
        orderId: r.orderId,
        paymentId: r.paymentId,
        amount: Number(r.amount) / 100,
        periodDays: r.periodDays,
        dueDate: r.dueDate,
        status: r.status,
        settledAt: r.settledAt,
        remark: r.remark,
        createdAt: r.createdAt,
      })),
      total,
    };
  }

  /** 核销账期应收（到期结算） */
  async settleReceivable(id: string): Promise<Receivable> {
    const receivable = await this.receivableRepo.findOne({
      where: { id },
    });
    if (!receivable) throw new NotFoundException('应收单不存在');
    if (receivable.status !== 'PENDING') {
      throw new BadRequestException(
        `应收单状态不允许核销: ${receivable.status}`,
      );
    }
    receivable.status = 'SETTLED';
    receivable.settledAt = new Date();
    return this.receivableRepo.save(receivable);
  }

  async listRefunds(params: {
    tenantId: string;
    orderId?: string;
    userId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
    scope?: DataScopeUser | null;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.refundRepo
      .createQueryBuilder('r')
      .where('r.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.orderId) {
      qb.andWhere('r.orderId = :orderId', { orderId: params.orderId });
    }
    if (params.userId) {
      qb.andWhere('r.userId = :userId', { userId: params.userId });
    }
    if (params.status) {
      qb.andWhere('r.status = :status', { status: params.status });
    }
    if (params.scope) {
      await this.dataScopeService.apply(qb, 'r', params.scope, {
        userColumn: 'userId',
        orgColumn: null,
      });
    }
    const [list, total] = await qb
      .orderBy('r.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total };
  }

  async listPayments(params: {
    tenantId: string;
    orderId?: string;
    userId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
    scope?: DataScopeUser | null;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.paymentRepo
      .createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.orderId) {
      qb.andWhere('p.orderId = :orderId', { orderId: params.orderId });
    }
    if (params.userId) {
      qb.andWhere('p.userId = :userId', { userId: params.userId });
    }
    if (params.status) {
      qb.andWhere('p.status = :status', { status: params.status });
    }
    if (params.scope) {
      await this.dataScopeService.apply(qb, 'p', params.scope, {
        userColumn: 'userId',
        orgColumn: null,
      });
    }
    const [list, total] = await qb
      .orderBy('p.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list: list.map((p) => this.toDto(p)), total };
  }

  /** 模拟支付成功（开发环境便捷入口） */
  async mockPaySuccess(paymentNo: string): Promise<any> {
    const payment = await this.paymentRepo.findOne({ where: { paymentNo } });
    if (!payment) throw new NotFoundException('支付单不存在');
    const channel = this.getChannel(payment.channel);
    const payload = JSON.parse(payment.payload ?? '{}');
    const raw = {
      paymentNo,
      amount: Number(payment.amount),
      channelTradeNo: payment.channelTradeNo,
      sign: channel['sign']
        ? channel['sign'](paymentNo, Number(payment.amount))
        : undefined,
      success: true,
      ...payload,
    };
    return this.handleCallback(payment.channel, raw);
  }

  private toDto(payment: Payment) {
    return {
      id: payment.id,
      paymentNo: payment.paymentNo,
      orderId: payment.orderId,
      channel: payment.channel,
      amount: Number(payment.amount) / 100,
      refundedAmount: Number(payment.refundedAmount) / 100,
      status: payment.status,
      paidAt: payment.paidAt,
      createdAt: payment.createdAt,
    };
  }
}
