import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Between, MoreThanOrEqual, LessThan } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { Order } from '../../database/entities/order.order.entity';
import { OrderItem } from '../../database/entities/order.order-item.entity';
import { OrderLog } from '../../database/entities/order.order-log.entity';
import { Address } from '../../database/entities/user.address.entity';
import { OrderStatus, OrderType } from '../../common/constants/enums';
import { OrderStateMachine } from './order-state-machine';
import { InventoryService } from '../inventory/inventory.service';
import { PromotionService } from '../promotion/promotion.service';
import { CatalogService } from '../catalog/catalog.service';
import { FreightService } from '../fulfillment/freight.service';
import { IdempotencyService } from '../../common/modules/idempotency/idempotency.service';
import { OutboxService } from '../../common/modules/outbox/outbox.service';
import { EventBus } from '../../common/modules/mq/event-bus';
import { RiskService } from '../risk/risk.service';
import { DataScopeService, DataScopeUser } from '../user/data-scope.service';
import { AuditService } from '../audit/audit.service';
import { generateBizNo } from '../../common/utils/id';
import { addMoney, mulMoney, subMoney } from '../../common/utils/money';

export interface CreateOrderItem {
  skuId: string;
  quantity: number;
}

export interface CreateOrderDto {
  userId: string;
  tenantId: string;
  orgId?: string | null;
  orderType?: OrderType;
  items: CreateOrderItem[];
  addressId?: string;
  /** 直接指定 SKU 与数量（AI 提案下单场景，跳过购物车） */
  itemsSource?: 'CART' | 'DIRECT';
  couponId?: string;
  idempotencyKey: string;
  remark?: string;
  source?: string;
  /**
   * 协议价覆盖（仅 B2B 询报价转订单可用），单位：分。
   * 受价格护栏约束：不得低于 SKU 售价的 PRICE_GUARDRAIL_FLOOR_RATIO。
   */
  priceOverrides?: Record<string, number>;
}

/** 价格护栏下限比例：协议价最低可到标价的 80% */
export const PRICE_GUARDRAIL_FLOOR_RATIO = 0.8;

export interface OrderDto {
  id: string;
  orderNo: string;
  status: OrderStatus;
  orderType?: OrderType;
  totalAmount: number;
  discountAmount: number;
  freightAmount: number;
  payAmount: number;
  refundAmount?: number;
  currency?: string;
  remark?: string | null;
  cancelReason?: string | null;
  paidAt?: Date | null;
  shippedAt?: Date | null;
  completedAt?: Date | null;
  items: any[];
  receiver?: any;
  createdAt: Date;
}

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name);

  constructor(
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(OrderItem) private readonly itemRepo: Repository<OrderItem>,
    @InjectRepository(OrderLog) private readonly logRepo: Repository<OrderLog>,
    @InjectRepository(Address)
    private readonly addressRepo: Repository<Address>,
    private readonly inventoryService: InventoryService,
    private readonly promotionService: PromotionService,
    private readonly catalogService: CatalogService,
    private readonly freightService: FreightService,
    private readonly idempotency: IdempotencyService,
    private readonly outbox: OutboxService,
    private readonly eventBus: EventBus,
    private readonly riskService: RiskService,
    private readonly dataScopeService: DataScopeService,
    private readonly auditService: AuditService,
  ) {}

  // ------------------------------------------------------------ 创建订单

  async createOrder(dto: CreateOrderDto): Promise<OrderDto> {
    // 幂等键 + 唯一约束 + 状态前置校验（三重保障）
    const scope = 'order:create';
    const fresh = await this.idempotency.begin(scope, dto.idempotencyKey);
    if (!fresh) {
      const existing = await this.findByIdempotencyKey(dto.idempotencyKey);
      if (existing) {
        this.logger.debug(`订单幂等命中，返回已有订单 ${existing.orderNo}`);
        return this.toDto(existing, await this.loadItems(existing.id));
      }
      throw new BadRequestException('订单正在创建中，请勿重复提交');
    }

    try {
      const order = await this.doCreateOrder(dto);
      await this.idempotency.complete(scope, dto.idempotencyKey, order.id);
      return order;
    } catch (e) {
      await this.idempotency.release(scope, dto.idempotencyKey);
      throw e;
    }
  }

  private async doCreateOrder(dto: CreateOrderDto): Promise<OrderDto> {
    if (!dto.items?.length) {
      throw new BadRequestException('订单必须包含至少一件商品');
    }

    // 1) 校验 SKU 并计算金额
    const skuIds = dto.items.map((i) => i.skuId);
    const skus = await this.catalogService.getSkuList(skuIds);
    const skuMap = new Map(skus.map((s) => [s.id, s]));
    const spuIds = Array.from(new Set(skus.map((s) => s.spuId)));
    const spus = await this.catalogService.getSpuList(spuIds);
    const spuMap = new Map(spus.map((s) => [s.id, s]));

    const lines: Array<{
      sku: any;
      spu: any;
      quantity: number;
      unitPrice: number;
    }> = [];

    for (const item of dto.items) {
      const sku = skuMap.get(item.skuId);
      if (!sku) throw new NotFoundException(`SKU 不存在: ${item.skuId}`);
      if (sku.status !== 'ACTIVE') {
        throw new BadRequestException(`商品已下架: ${sku.name}`);
      }
      const spu = spuMap.get(sku.spuId);
      if (spu && spu.status !== 'ON_SALE') {
        throw new BadRequestException(`商品未上架: ${spu.title}`);
      }
      if (item.quantity <= 0) {
        throw new BadRequestException('商品数量必须大于 0');
      }

      // 协议价（仅 B2B）+ 价格护栏
      let unitPrice = Number(sku.price);
      const override = dto.priceOverrides?.[item.skuId];
      if (override !== undefined && override !== null) {
        if (dto.orderType !== OrderType.B2B) {
          throw new BadRequestException('仅企业采购订单支持协议价');
        }
        const floor = Math.floor(unitPrice * PRICE_GUARDRAIL_FLOOR_RATIO);
        if (override <= 0) {
          throw new BadRequestException('协议价必须大于 0');
        }
        if (override < floor) {
          throw new BadRequestException(
            `协议价低于价格护栏，商品「${sku.name}」最低可定价 ${(floor / 100).toFixed(2)} 元`,
          );
        }
        unitPrice = override;
      }

      lines.push({
        sku,
        spu,
        quantity: item.quantity,
        unitPrice,
      });
    }

    // 2) 优惠计算
    const discount = await this.promotionService.calculate({
      tenantId: dto.tenantId,
      userId: dto.userId,
      items: lines.map((l) => ({
        skuId: l.sku.id,
        spuId: l.spu?.id ?? '',
        categoryId: l.spu?.categoryId ?? null,
        merchantId: l.spu?.merchantId ?? null,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
      })),
      couponId: dto.couponId,
    });

    // 3) 收货地址
    const address = dto.addressId
      ? await this.addressRepo.findOne({
          where: { id: dto.addressId, userId: dto.userId },
        })
      : null;
    if (dto.addressId && !address) {
      throw new NotFoundException('收货地址不存在');
    }

    // 3.5) 运费计算（文档 20.1）：按订单级计算，不摊入商品行金额
    const freight = await this.freightService.calculate({
      tenantId: dto.tenantId,
      province: address?.province ?? null,
      items: lines.map((l) => ({
        skuId: l.sku.id,
        merchantId: l.spu?.merchantId ?? null,
        weight: Number(l.sku.weight ?? 0),
        quantity: l.quantity,
        subtotal: mulMoney(l.unitPrice, l.quantity),
      })),
    });
    // 实付 = 商品总额 - 优惠 + 运费
    const payAmount = Math.max(
      0,
      addMoney(
        subMoney(discount.totalAmount, discount.discountAmount),
        freight.freightAmount,
      ),
    );

    // 3.6) 交易风控（文档 11.4 / 11.5）：以含运费的最终应付金额评估
    const risk = await this.riskService.evaluate({
      tenantId: dto.tenantId,
      userId: dto.userId,
      amount: payAmount,
    });
    if (risk.decision !== 'ALLOW') {
      await this.riskService.record({
        tenantId: dto.tenantId,
        userId: dto.userId,
        riskType: risk.riskType,
        riskScore: risk.riskScore,
        hitRules: risk.hitRules,
        decision: risk.decision,
      });
    }
    if (risk.decision === 'BLOCK') {
      throw new BadRequestException(
        `交易被风控拦截：${risk.hitRules.join('；')}`,
      );
    }

    // 4) 库存预占
    // 预占 bizId 必须与订单 id 一致，否则取消/超时关单无法回补库存。
    const orderId = randomUUID();
    const reserve = await this.inventoryService.reserve(
      dto.tenantId,
      orderId,
      lines.map((l) => ({ skuId: l.sku.id, quantity: l.quantity })),
    );
    if (!reserve.success) {
      throw new BadRequestException(reserve.message ?? '库存不足');
    }

    const warehouseId = reserve.locks[0]?.warehouseId ?? null;

    try {
      // 5) 落库
      const order = await this.orderRepo.save(
        this.orderRepo.create({
          id: orderId,
          orderNo: generateBizNo('ORD'),
          tenantId: dto.tenantId,
          userId: dto.userId,
          orgId: dto.orgId ?? null,
          orderType: dto.orderType ?? OrderType.B2C,
          status: OrderStatus.PENDING_PAYMENT,
          totalAmount: String(discount.totalAmount),
          discountAmount: String(discount.discountAmount),
          freightAmount: String(freight.freightAmount),
          payAmount: String(payAmount),
          refundAmount: '0',
          currency: 'CNY',
          receiverId: address?.id ?? null,
          receiverName: address?.receiverName ?? null,
          receiverPhone: address?.receiverPhone ?? null,
          receiverAddress: address
            ? `${address.province}${address.city}${address.district}${address.detailAddress}`
            : null,
          warehouseId,
          idempotencyKey: dto.idempotencyKey,
          remark: dto.remark ?? null,
          closeDeadline: new Date(Date.now() + 15 * 60 * 1000),
          source: dto.source ?? 'WEB',
        }),
      );

      const orderItems = await this.itemRepo.save(
        lines.map((l) =>
          this.itemRepo.create({
            tenantId: dto.tenantId,
            orderId: order.id,
            skuId: l.sku.id,
            spuId: l.spu?.id ?? null,
            productName: l.spu?.title ?? l.sku.name,
            skuName: l.sku.name,
            image: l.sku.image,
            specs: l.sku.specs,
            quantity: l.quantity,
            unitPrice: String(l.unitPrice),
            subtotal: String(mulMoney(l.unitPrice, l.quantity)),
            discountAmount: String(discount.lineDiscounts[l.sku.id] ?? 0),
          }),
        ),
      );

      await this.logRepo.save(
        this.logRepo.create({
          tenantId: dto.tenantId,
          orderId: order.id,
          fromStatus: null,
          toStatus: OrderStatus.PENDING_PAYMENT,
          operatorId: dto.userId,
          operatorType: 'USER',
          reason: '订单创建',
        }),
      );

      // 6) 本地消息表
      await this.outbox.enqueue(
        'order.created',
        'ecommerce.order.events',
        order.id,
        {
          orderId: order.id,
          orderNo: order.orderNo,
          userId: dto.userId,
          tenantId: dto.tenantId,
          payAmount,
          items: lines.map((l) => ({ skuId: l.sku.id, quantity: l.quantity })),
        },
      );

      // 7) 锁定优惠券（下单锁定 → 支付核销 / 取消释放）
      if (discount.appliedCoupon) {
        await this.promotionService.lockCoupon(
          discount.appliedCoupon.userCouponId,
          order.id,
        );
      }

      // 8) 审计（文档 11.6 关键交易操作可追溯）
      await this.auditService.record({
        tenantId: dto.tenantId,
        userId: dto.userId,
        module: 'order',
        action: 'order.create',
        targetType: 'Order',
        targetId: order.id,
        message: `创建订单 ${order.orderNo}`,
        detail: {
          orderNo: order.orderNo,
          orderType: order.orderType,
          payAmount: discount.payAmount,
          source: dto.source ?? 'WEB',
        },
      });

      return this.toDto(order, orderItems);
    } catch (e) {
      // 补偿：释放库存与优惠券
      await this.inventoryService.release(orderId);
      await this.promotionService.releaseCouponByOrder(orderId);
      throw e;
    }
  }

  async findByIdempotencyKey(key: string): Promise<Order | null> {
    return this.orderRepo.findOne({ where: { idempotencyKey: key } });
  }

  // ------------------------------------------------------------ 状态流转

  /**
   * 统一状态流转入口（落地约束 #2）。
   */
  async transition(
    orderId: string,
    toStatus: OrderStatus,
    options: {
      operatorId?: string;
      operatorType?: string;
      reason?: string;
      detail?: any;
    } = {},
  ): Promise<Order> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');

    const fromStatus = order.status;
    OrderStateMachine.assertTransition(fromStatus, toStatus);

    order.status = toStatus;

    switch (toStatus) {
      case OrderStatus.PAID:
        order.paidAt = new Date();
        break;
      case OrderStatus.SHIPPED:
        order.shippedAt = new Date();
        break;
      case OrderStatus.COMPLETED:
        order.completedAt = new Date();
        break;
      default:
        break;
    }

    const saved = await this.orderRepo.save(order);

    await this.logRepo.save(
      this.logRepo.create({
        tenantId: order.tenantId,
        orderId: order.id,
        fromStatus,
        toStatus,
        operatorId: options.operatorId ?? null,
        operatorType: options.operatorType ?? 'SYSTEM',
        reason: options.reason ?? null,
        detail: options.detail ? JSON.stringify(options.detail) : null,
      }),
    );

    await this.outbox.enqueue(
      `order.status.${toStatus.toLowerCase()}`,
      'ecommerce.order.events',
      order.id,
      {
        orderId: order.id,
        orderNo: order.orderNo,
        fromStatus,
        toStatus,
        tenantId: order.tenantId,
        userId: order.userId,
      },
    );

    return saved;
  }

  /** 取消订单 */
  async cancelOrder(
    orderId: string,
    userId: string,
    reason?: string,
    operatorType = 'USER',
  ): Promise<Order> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');
    if (order.userId !== userId && operatorType === 'USER') {
      throw new BadRequestException('无权取消该订单');
    }

    const updated = await this.transition(orderId, OrderStatus.CANCELLED, {
      operatorId: userId,
      operatorType,
      reason: reason ?? '用户取消',
    });

    // 释放库存与优惠
    await this.inventoryService.release(orderId);
    await this.promotionService.releaseCouponByOrder(orderId);
    const items = await this.itemRepo.find({ where: { orderId } });
    await this.catalogService.incrementSales(items[0]?.skuId ?? '', 0);

    await this.eventBus.publish({
      type: 'order.cancelled',
      topic: 'ecommerce.order.events',
      aggregateId: orderId,
      payload: { orderId, tenantId: order.tenantId },
    });

    await this.auditService.record({
      tenantId: order.tenantId,
      userId,
      operatorType,
      module: 'order',
      action: 'order.cancel',
      targetType: 'Order',
      targetId: orderId,
      message: `取消订单 ${order.orderNo}`,
      detail: { orderNo: order.orderNo, reason: reason ?? '用户取消' },
    });

    return updated;
  }

  /** 确认收货 */
  async confirmReceipt(orderId: string, userId: string): Promise<Order> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');
    if (order.userId !== userId) {
      throw new BadRequestException('无权操作该订单');
    }
    const shipped = await this.transition(orderId, OrderStatus.RECEIVED, {
      operatorId: userId,
      operatorType: 'USER',
      reason: '确认收货',
    });
    return this.transition(orderId, OrderStatus.COMPLETED, {
      operatorId: userId,
      operatorType: 'SYSTEM',
      reason: '订单完成',
    });
  }

  /**
   * 修改收货信息（文档 6.2）。
   * 仅未发货订单可改；下单时未选地址的订单允许补填地址。
   */
  async updateReceiver(
    orderId: string,
    userId: string,
    dto: {
      addressId?: string;
      receiverName?: string;
      receiverPhone?: string;
      receiverAddress?: string;
    },
  ): Promise<Order> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');
    if (order.userId !== userId) {
      throw new BadRequestException('无权修改该订单的收货信息');
    }
    if (
      ![OrderStatus.PENDING_PAYMENT, OrderStatus.PAID].includes(order.status)
    ) {
      throw new BadRequestException(
        `订单已发货或已结束，不允许修改收货信息: ${order.status}`,
      );
    }

    const before = {
      receiverName: order.receiverName,
      receiverPhone: order.receiverPhone,
      receiverAddress: order.receiverAddress,
    };

    if (dto.addressId) {
      const address = await this.addressRepo.findOne({
        where: { id: dto.addressId, userId },
      });
      if (!address) throw new NotFoundException('收货地址不存在');
      order.receiverId = address.id;
      order.receiverName = address.receiverName;
      order.receiverPhone = address.receiverPhone;
      order.receiverAddress =
        `${address.province}${address.city}${address.district}${address.detailAddress}`;
    }
    if (dto.receiverName !== undefined) {
      order.receiverName = dto.receiverName;
    }
    if (dto.receiverPhone !== undefined) {
      order.receiverPhone = dto.receiverPhone;
    }
    if (dto.receiverAddress !== undefined) {
      order.receiverAddress = dto.receiverAddress;
    }

    if (!order.receiverName || !order.receiverPhone || !order.receiverAddress) {
      throw new BadRequestException('收货人、联系电话与收货地址不能为空');
    }

    const saved = await this.orderRepo.save(order);

    await this.logRepo.save(
      this.logRepo.create({
        tenantId: order.tenantId,
        orderId: order.id,
        fromStatus: order.status,
        toStatus: order.status,
        operatorId: userId,
        operatorType: 'USER',
        reason: '修改收货信息',
        detail: JSON.stringify({ before, after: {
          receiverName: saved.receiverName,
          receiverPhone: saved.receiverPhone,
          receiverAddress: saved.receiverAddress,
        } }),
      }),
    );

    await this.auditService.record({
      tenantId: order.tenantId,
      userId,
      operatorType: 'USER',
      module: 'order',
      action: 'order.receiver.update',
      targetType: 'Order',
      targetId: order.id,
      message: `修改订单 ${order.orderNo} 收货信息`,
      detail: { before, after: {
        receiverName: saved.receiverName,
        receiverPhone: saved.receiverPhone,
        receiverAddress: saved.receiverAddress,
      } },
    });

    return saved;
  }

  /** 超时未支付关单（定时任务） */
  async closeExpiredOrders(): Promise<number> {
    const now = new Date();
    const expired = await this.orderRepo.find({
      where: {
        status: OrderStatus.PENDING_PAYMENT,
        closeDeadline: LessThan(now),
      },
    });
    let count = 0;
    for (const order of expired) {
      try {
        await this.transition(order.id, OrderStatus.CLOSED, {
          operatorType: 'SYSTEM',
          reason: '超时未支付，系统自动关闭',
        });
        await this.inventoryService.release(order.id);
        await this.promotionService.releaseCouponByOrder(order.id);
        count += 1;
      } catch (e) {
        this.logger.warn(`关闭超时订单失败 ${order.orderNo}: ${(e as Error).message}`);
      }
    }
    if (count) {
      this.logger.log(`已自动关闭 ${count} 笔超时未支付订单`);
    }
    return count;
  }

  // ------------------------------------------------------------ 查询

  async getOrder(orderId: string, userId?: string): Promise<OrderDto> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');
    if (userId && order.userId !== userId) {
      throw new NotFoundException('订单不存在');
    }
    return this.toDto(order, await this.loadItems(orderId));
  }

  async listOrders(params: {
    tenantId: string;
    userId?: string;
    status?: string;
    keyword?: string;
    page?: number;
    pageSize?: number;
    /** 数据权限主体（文档 4.2） */
    scope?: DataScopeUser | null;
  }): Promise<{ list: OrderDto[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.orderRepo
      .createQueryBuilder('o')
      .where('o.tenantId = :tenantId', { tenantId: params.tenantId });

    if (params.userId) {
      qb.andWhere('o.userId = :userId', { userId: params.userId });
    }
    if (params.status) {
      qb.andWhere('o.status = :status', { status: params.status });
    }
    if (params.keyword) {
      qb.andWhere('o.orderNo LIKE :kw', { kw: `%${params.keyword}%` });
    }
    if (params.scope) {
      await this.dataScopeService.apply(qb, 'o', params.scope);
    }

    const [list, total] = await qb
      .orderBy('o.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    const dtos: OrderDto[] = [];
    for (const order of list) {
      dtos.push(this.toDto(order, await this.loadItems(order.id)));
    }
    return { list: dtos, total };
  }

  async listOrderLogs(orderId: string): Promise<OrderLog[]> {
    return this.logRepo.find({
      where: { orderId },
      order: { createdAt: 'ASC' },
    });
  }

  private async loadItems(orderId: string): Promise<OrderItem[]> {
    return this.itemRepo.find({ where: { orderId } });
  }

  private toDto(order: Order, items: OrderItem[]): OrderDto {
    return {
      id: order.id,
      orderNo: order.orderNo,
      status: order.status,
      orderType: order.orderType,
      totalAmount: Number(order.totalAmount) / 100,
      discountAmount: Number(order.discountAmount) / 100,
      freightAmount: Number(order.freightAmount) / 100,
      payAmount: Number(order.payAmount) / 100,
      refundAmount: Number(order.refundAmount) / 100,
      currency: order.currency,
      receiver: {
        name: order.receiverName,
        phone: order.receiverPhone,
        address: order.receiverAddress,
      },
      remark: order.remark,
      cancelReason: order.cancelReason,
      items: items.map((i) => ({
        id: i.id,
        skuId: i.skuId,
        spuId: i.spuId,
        productName: i.productName,
        skuName: i.skuName,
        image: i.image,
        specs: i.specs ? JSON.parse(i.specs) : {},
        quantity: i.quantity,
        unitPrice: Number(i.unitPrice) / 100,
        subtotal: Number(i.subtotal) / 100,
        discountAmount: Number(i.discountAmount) / 100,
        returnedQty: i.returnedQty,
        refundedAmount: Number(i.refundedAmount) / 100,
      })),
      createdAt: order.createdAt,
      paidAt: order.paidAt,
      shippedAt: order.shippedAt,
      completedAt: order.completedAt,
    };
  }
}
