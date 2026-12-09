import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Shipment } from '../../database/entities/fulfillment.shipment.entity';
import { LogisticsTrack } from '../../database/entities/fulfillment.logistics.entity';
import { Order } from '../../database/entities/order.order.entity';
import { OrderItem } from '../../database/entities/order.order-item.entity';
import { Address } from '../../database/entities/user.address.entity';
import { Spu } from '../../database/entities/catalog.spu.entity';
import { OrderStatus } from '../../common/constants/enums';
import { InventoryService } from '../inventory/inventory.service';
import { OrderService } from '../order/order.service';
import { generateBizNo } from '../../common/utils/id';

export interface RouteResult {
  warehouseId: string;
  warehouseName: string;
  deliveryHours: number;
  deliveryCost: number;
  reason: string;
}

/**
 * 履约服务（文档 8.3 / 8.4）：
 * 按库存位置、配送成本、时效自动分配履约节点。
 */
@Injectable()
export class FulfillmentService {
  private readonly logger = new Logger(FulfillmentService.name);
  /** 超时未发货预警阈值（小时） */
  private readonly shipDeadlineHours = 24;

  constructor(
    @InjectRepository(Shipment)
    private readonly shipmentRepo: Repository<Shipment>,
    @InjectRepository(LogisticsTrack)
    private readonly trackRepo: Repository<LogisticsTrack>,
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly itemRepo: Repository<OrderItem>,
    @InjectRepository(Address)
    private readonly addressRepo: Repository<Address>,
    @InjectRepository(Spu) private readonly spuRepo: Repository<Spu>,
    private readonly inventoryService: InventoryService,
    private readonly orderService: OrderService,
  ) {}

  /**
   * 智能履约路由：按库存位置 → 配送成本 → 时效 → 优先级 依次打分。
   */
  async route(orderId: string, province?: string): Promise<RouteResult> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');

    // 履约节点必须在订单所属租户内选择
    const warehouses = await this.inventoryService.listWarehouses(
      order.tenantId,
    );
    if (!warehouses.length) {
      throw new BadRequestException('没有可用的履约节点');
    }

    const items = await this.itemRepo.find({ where: { orderId } });
    const skuIds = items.map((i) => i.skuId);
    if (!skuIds.length) {
      throw new BadRequestException('订单没有商品明细，无法路由');
    }

    // 收货省份用于同省配送打分
    let targetProvince = province;
    if (!targetProvince && order.receiverId) {
      const address = await this.addressRepo.findOne({
        where: { id: order.receiverId },
      });
      targetProvince = address?.province ?? undefined;
    }

    // 评估每个仓库能覆盖的库存量
    const scored = [];
    for (const wh of warehouses) {
      const covered = await this.coverRate(skuIds, wh.id);
      scored.push({
        warehouse: wh,
        covered,
        sameProvince:
          targetProvince && wh.province === targetProvince ? 1 : 0,
      });
    }

    scored.sort((a, b) => {
      if (b.covered !== a.covered) return b.covered - a.covered;
      if (b.sameProvince !== a.sameProvince) return b.sameProvince - a.sameProvince;
      const costA = Number(a.warehouse.deliveryCost);
      const costB = Number(b.warehouse.deliveryCost);
      if (costA !== costB) return costA - costB;
      if (a.warehouse.deliveryHours !== b.warehouse.deliveryHours) {
        return a.warehouse.deliveryHours - b.warehouse.deliveryHours;
      }
      return a.warehouse.priority - b.warehouse.priority;
    });

    const best = scored[0];
    const reasons: string[] = [];
    if (best.covered >= skuIds.length) reasons.push('库存全量覆盖');
    else reasons.push(`库存覆盖 ${best.covered}/${skuIds.length}`);
    if (best.sameProvince) reasons.push('同省配送');
    reasons.push(`时效 ${best.warehouse.deliveryHours}h`);

    return {
      warehouseId: best.warehouse.id,
      warehouseName: best.warehouse.name,
      deliveryHours: best.warehouse.deliveryHours,
      deliveryCost: Number(best.warehouse.deliveryCost),
      reason: reasons.join('，'),
    };
  }

  private async coverRate(
    skuIds: string[],
    warehouseId: string,
  ): Promise<number> {
    let covered = 0;
    for (const skuId of skuIds) {
      const stocks = await this.inventoryService.getStockDetail(skuId);
      const stock = stocks.find((s) => s.warehouseId === warehouseId);
      if (stock && stock.available > 0) covered += 1;
    }
    return covered;
  }

  /** 发货 */
  async ship(
    orderId: string,
    params: {
      warehouseId?: string;
      logisticsCode?: string;
      logisticsName?: string;
      trackingNo?: string;
      operatorId?: string;
    },
  ): Promise<Shipment> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');
    if (order.status !== OrderStatus.PAID) {
      throw new BadRequestException(
        `当前订单状态不可发货: ${order.status}（需为 PAID）`,
      );
    }

    const route = params.warehouseId
      ? null
      : await this.route(orderId);
    const warehouseId = params.warehouseId ?? route?.warehouseId ?? order.warehouseId;
    if (!warehouseId) throw new BadRequestException('无法确定履约仓库');

    const items = await this.itemRepo.find({ where: { orderId } });

    const shipment = await this.shipmentRepo.save(
      this.shipmentRepo.create({
        shipmentNo: generateBizNo('SHP'),
        tenantId: order.tenantId,
        orderId: order.id,
        warehouseId,
        logisticsCode: params.logisticsCode ?? null,
        logisticsName: params.logisticsName ?? null,
        trackingNo: params.trackingNo ?? `TN${Date.now().toString(36).toUpperCase()}`,
        status: 'SHIPPED',
        shippedAt: new Date(),
        deadlineAt: new Date(
          Date.now() + this.shipDeadlineHours * 60 * 60 * 1000,
        ),
        items: JSON.stringify(
          items.map((i) => ({ skuId: i.skuId, quantity: i.quantity })),
        ),
      }),
    );

    await this.trackRepo.save(
      this.trackRepo.create({
        tenantId: order.tenantId,
        shipmentId: shipment.id,
        context: '商品已出库，运输中',
        location: null,
        occurredAt: new Date(),
      }),
    );

    // 订单状态流转：PAID -> PENDING_FULFILLMENT -> FULFILLED -> SHIPPED
    if (order.status === OrderStatus.PAID) {
      await this.orderService.transition(
        orderId,
        OrderStatus.PENDING_FULFILLMENT,
        {
          operatorId: params.operatorId,
          operatorType: 'MERCHANT',
          reason: '商家接单',
        },
      );
    }
    await this.orderService.transition(orderId, OrderStatus.FULFILLED, {
      operatorId: params.operatorId,
      operatorType: 'MERCHANT',
      reason: '商品出库',
    });
    await this.orderService.transition(orderId, OrderStatus.SHIPPED, {
      operatorId: params.operatorId,
      operatorType: 'MERCHANT',
      reason: '已发货',
    });

    return shipment;
  }

  /**
   * 商家发货（文档 11.3）：校验订单含该商家商品后才能发货。
   */
  async shipByMerchant(
    orderId: string,
    merchantId: string,
    params: {
      warehouseId?: string;
      logisticsCode?: string;
      logisticsName?: string;
      trackingNo?: string;
      operatorId?: string;
    },
  ): Promise<Shipment> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');

    const items = await this.itemRepo.find({ where: { orderId } });
    const merchantItemIds = await this.merchantOwnedItemIds(
      order.tenantId,
      merchantId,
      items,
    );
    if (!merchantItemIds.length) {
      throw new BadRequestException('该订单不包含本商家的商品，无法发货');
    }

    return this.ship(orderId, params);
  }

  /** 判定订单明细中归属该商家的商品 */
  private async merchantOwnedItemIds(
    tenantId: string,
    merchantId: string,
    items: OrderItem[],
  ): Promise<string[]> {
    if (!items.length) return [];
    const spuIds = Array.from(new Set(items.map((i) => i.spuId)));
    const spus = await this.spuRepo.find({
      where: { id: In(spuIds), tenantId, merchantId },
    });
    const owned = new Set(spus.map((s) => s.id));
    return items
      .filter((i) => owned.has(i.spuId))
      .map((i) => i.id);
  }

  /** 录入物流轨迹 */
  async addTrack(
    shipmentId: string,
    context: string,
    location?: string,
    occurredAt?: Date,
  ): Promise<LogisticsTrack> {
    const shipment = await this.shipmentRepo.findOne({
      where: { id: shipmentId },
    });
    if (!shipment) throw new NotFoundException('发货单不存在');
    return this.trackRepo.save(
      this.trackRepo.create({
        tenantId: shipment.tenantId,
        shipmentId,
        context,
        location: location ?? null,
        occurredAt: occurredAt ?? new Date(),
      }),
    );
  }

  /** 签收 */
  async sign(shipmentId: string): Promise<Shipment> {
    const shipment = await this.shipmentRepo.findOne({
      where: { id: shipmentId },
    });
    if (!shipment) throw new NotFoundException('发货单不存在');
    shipment.status = 'SIGNED';
    shipment.signedAt = new Date();
    const saved = await this.shipmentRepo.save(shipment);
    await this.addTrack(shipmentId, '用户已签收');
    return saved;
  }

  async listShipments(params: {
    tenantId: string;
    orderId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.shipmentRepo
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.orderId) {
      qb.andWhere('s.orderId = :orderId', { orderId: params.orderId });
    }
    if (params.status) {
      qb.andWhere('s.status = :status', { status: params.status });
    }
    const [list, total] = await qb
      .orderBy('s.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total };
  }

  async getShipmentByOrder(orderId: string): Promise<Shipment | null> {
    return this.shipmentRepo.findOne({
      where: { orderId },
      order: { createdAt: 'DESC' },
    });
  }

  async listTracks(shipmentId: string): Promise<LogisticsTrack[]> {
    return this.trackRepo.find({
      where: { shipmentId },
      order: { occurredAt: 'DESC' },
    });
  }

  /**
   * 履约监控：超时未发货预警（文档 8.4）。
   * 口径：订单已支付（PAID）但超过发货时限仍未生成发货单。
   */
  async listOverdueShipments(tenantId: string): Promise<any[]> {
    const now = Date.now();
    const paidOrders = await this.orderRepo.find({
      where: { tenantId, status: OrderStatus.PAID },
    });

    const shippedOrderIds = new Set(
      (await this.shipmentRepo.find({ where: { tenantId } })).map(
        (s) => s.orderId,
      ),
    );

    const overdue = [];
    for (const order of paidOrders) {
      if (shippedOrderIds.has(order.id)) continue;
      const base = order.paidAt?.getTime() ?? order.createdAt.getTime();
      const deadlineAt = new Date(base + this.shipDeadlineHours * 3600_000);
      if (deadlineAt.getTime() >= now) continue;
      overdue.push({
        orderId: order.id,
        orderNo: order.orderNo,
        shipmentNo: null,
        tenantId: order.tenantId,
        paidAt: order.paidAt,
        deadlineAt,
        overdueHours: Math.floor((now - deadlineAt.getTime()) / 3600_000),
      });
    }
    return overdue.sort(
      (a, b) => b.overdueHours - a.overdueHours,
    );
  }

  // ------------------------------------------------------------ 订单拆分（文档 20.4）

  /**
   * 订单拆分为多个发货单（按商家 + 仓库维度）。
   *
   * 幂等：以「订单号 + 拆分明细指纹」作为幂等键，重复触发不产生重复发货单。
   * 支付口径不变：先支付主订单，拆分明细按发货单归属结算，不做二次收款。
   */
  async splitOrder(
    orderId: string,
    params: { operatorId?: string; warehouseId?: string } = {},
  ): Promise<Shipment[]> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');
    if (
      ![OrderStatus.PAID, OrderStatus.PENDING_FULFILLMENT].includes(
        order.status,
      )
    ) {
      throw new BadRequestException(
        `当前订单状态不允许拆分: ${order.status}`,
      );
    }

    // 已拆分则直接返回现有发货单（幂等）
    const existing = await this.shipmentRepo.find({
      where: { orderId },
      order: { createdAt: 'ASC' },
    });
    if (existing.length) return existing;

    const items = await this.itemRepo.find({ where: { orderId } });
    if (!items.length) throw new BadRequestException('订单没有商品明细');

    // 解析每个明细的商家归属与预占仓库
    const spuIds = Array.from(new Set(items.map((i) => i.spuId).filter(Boolean))) as string[];
    const spus = await this.spuRepo.find({
      where: { id: In(spuIds), tenantId: order.tenantId },
    });
    const spuMap = new Map(spus.map((s) => [s.id, s]));

    // 预占记录：SKU -> 仓库
    const locks = await this.inventoryService.listLocksByOrder(orderId);
    const lockWarehouse = new Map<string, string>();
    for (const lock of locks) {
      if (!lockWarehouse.has(lock.skuId)) {
        lockWarehouse.set(lock.skuId, lock.warehouseId);
      }
    }

    // 按 商家 + 仓库 分组
    const groups = new Map<
      string,
      { merchantId: string | null; warehouseId: string; items: OrderItem[] }
    >();
    for (const item of items) {
      const spu = item.spuId ? spuMap.get(item.spuId) : undefined;
      const merchantId = spu?.merchantId ?? null;
      const warehouseId =
        params.warehouseId ??
        lockWarehouse.get(item.skuId) ??
        order.warehouseId ??
        '';
      const key = `${merchantId ?? '__PLATFORM__'}::${warehouseId}`;
      if (!groups.has(key)) {
        groups.set(key, { merchantId, warehouseId, items: [] });
      }
      groups.get(key)!.items.push(item);
    }

    const shipments: Shipment[] = [];
    for (const group of groups.values()) {
      const groupAmount = group.items.reduce(
        (sum, i) => sum + Number(i.subtotal ?? 0),
        0,
      );
      const groupDiscount = group.items.reduce(
        (sum, i) => sum + Number(i.discountAmount ?? 0),
        0,
      );

      const shipment = await this.shipmentRepo.save(
        this.shipmentRepo.create({
          shipmentNo: generateBizNo('SHP'),
          tenantId: order.tenantId,
          orderId: order.id,
          warehouseId: group.warehouseId,
          merchantId: group.merchantId,
          status: 'PENDING',
          deadlineAt: new Date(
            Date.now() + this.shipDeadlineHours * 60 * 60 * 1000,
          ),
          items: JSON.stringify(
            group.items.map((i) => ({
              orderItemId: i.id,
              skuId: i.skuId,
              quantity: i.quantity,
            })),
          ),
          subtotal: String(groupAmount),
          discountAmount: String(groupDiscount),
        }),
      );
      shipments.push(shipment);
    }

    this.logger.log(
      `订单 ${order.orderNo} 已拆分为 ${shipments.length} 个发货单`,
    );
    return shipments;
  }

  /**
   * 按发货单发货：仅对该发货单覆盖的商品流转订单状态。
   * 全部发货单发货后订单才进入 SHIPPED。
   */
  async shipByShipment(
    shipmentId: string,
    params: {
      logisticsCode?: string;
      logisticsName?: string;
      trackingNo?: string;
      operatorId?: string;
    },
  ): Promise<Shipment> {
    const shipment = await this.shipmentRepo.findOne({
      where: { id: shipmentId },
    });
    if (!shipment) throw new NotFoundException('发货单不存在');
    if (shipment.status !== 'PENDING') {
      throw new BadRequestException(
        `发货单状态不允许发货: ${shipment.status}`,
      );
    }

    const order = await this.orderRepo.findOne({
      where: { id: shipment.orderId },
    });
    if (!order) throw new NotFoundException('订单不存在');

    shipment.logisticsCode = params.logisticsCode ?? null;
    shipment.logisticsName = params.logisticsName ?? null;
    shipment.trackingNo =
      params.trackingNo ?? `TN${Date.now().toString(36).toUpperCase()}`;
    shipment.status = 'SHIPPED';
    shipment.shippedAt = new Date();
    const saved = await this.shipmentRepo.save(shipment);

    await this.addTrack(shipmentId, '商品已出库，运输中');

    // 全部发货单已发货，订单才进入 SHIPPED
    const all = await this.shipmentRepo.find({
      where: { orderId: order.id },
    });
    const allShipped = all.every((s) => s.status !== 'PENDING');
    if (allShipped && order.status === OrderStatus.PAID) {
      await this.orderService.transition(
        order.id,
        OrderStatus.PENDING_FULFILLMENT,
        {
          operatorId: params.operatorId,
          operatorType: 'MERCHANT',
          reason: '商家接单',
        },
      );
      await this.orderService.transition(order.id, OrderStatus.FULFILLED, {
        operatorId: params.operatorId,
        operatorType: 'MERCHANT',
        reason: '商品出库',
      });
      await this.orderService.transition(order.id, OrderStatus.SHIPPED, {
        operatorId: params.operatorId,
        operatorType: 'MERCHANT',
        reason: '已发货',
      });
    }

    return saved;
  }
}
