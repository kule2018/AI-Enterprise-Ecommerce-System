import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SearchService } from '../search/search.service';
import { CatalogService } from '../catalog/catalog.service';
import { CartService } from '../cart/cart.service';
import { OrderService } from '../order/order.service';
import { InventoryService } from '../inventory/inventory.service';
import { FulfillmentService } from '../fulfillment/fulfillment.service';
import { PromotionService } from '../promotion/promotion.service';
import { ProposalService } from './proposal.service';
import { AiSessionService } from './ai-session.service';
import { AuditService } from '../audit/audit.service';
import { UserService } from '../user/user.service';
import { ProposalType } from '../../common/constants/enums';

/**
 * AI 工具服务：Agent 平面通过内部令牌调用。
 * 落地约束 #6：读工具与写提案工具在注册层严格分离。
 * - 读工具：只读，可直接执行
 * - 写工具：只生成提案，不直接生效
 */
@Injectable()
export class AiToolService {
  private readonly logger = new Logger(AiToolService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly searchService: SearchService,
    private readonly catalogService: CatalogService,
    private readonly cartService: CartService,
    private readonly orderService: OrderService,
    private readonly inventoryService: InventoryService,
    private readonly fulfillmentService: FulfillmentService,
    private readonly promotionService: PromotionService,
    private readonly proposalService: ProposalService,
    private readonly sessions: AiSessionService,
    private readonly auditService: AuditService,
    private readonly userService: UserService,
  ) {}

  /** 内部令牌校验（Agent -> Gateway） */
  assertInternalToken(token?: string): void {
    const expected = this.config.get<string>('ai.internalToken');
    if (!token || token !== expected) {
      throw new UnauthorizedException('内部令牌校验失败');
    }
  }

  /**
   * 补全上下文中的租户与用户信息。
   * Agent 侧可能仅携带 userId，此处回查真实租户，避免跨租户数据污染。
   */
  async resolveContext(ctx: {
    tenantId?: string;
    userId?: string;
    sessionId?: string;
    traceId?: string;
  }): Promise<{
    tenantId: string;
    userId: string;
    sessionId: string;
    traceId?: string;
  }> {
    let tenantId = ctx.tenantId ?? '';
    let userId = ctx.userId ?? '';

    if ((!tenantId || !userId) && userId) {
      const user = await this.userService.findById(userId);
      if (user) {
        tenantId = tenantId || user.tenantId;
        userId = userId || user.id;
      }
    }
    if (!tenantId) {
      tenantId = await this.catalogService.resolveDefaultTenantId();
    }
    return {
      tenantId,
      userId,
      sessionId: ctx.sessionId ?? `sess_${Date.now().toString(36)}`,
      traceId: ctx.traceId,
    };
  }

  // ------------------------------------------------------------ 读工具

  /** 搜商品 */
  async searchProducts(params: {
    tenantId: string;
    keyword: string;
    categoryId?: string;
    brandId?: string;
    minPrice?: number;
    maxPrice?: number;
    page?: number;
    pageSize?: number;
  }): Promise<any> {
    return this.searchService.search(params);
  }

  /** RAG 知识库检索（文档 10.5） */
  async searchKnowledge(params: {
    tenantId: string;
    query: string;
    topK?: number;
  }): Promise<any> {
    return this.sessions.searchKnowledge(
      params.tenantId,
      params.query,
      params.topK ?? 5,
    );
  }

  /** 查商品详情 */
  async getProduct(params: {
    tenantId: string;
    spuId: string;
  }): Promise<any> {
    const detail = await this.catalogService.getSpuDetail(
      params.spuId,
      params.tenantId,
    );
    return {
      id: detail.id,
      title: detail.title,
      price: detail.minPrice,
      marketPrice: detail.marketPrice,
      specs: detail.specDefinition,
      attributes: detail.attributes,
      skus: detail.skus,
      stock: detail.skus.reduce(
        (sum: number, s: any) => sum + (s.stock ?? 0),
        0,
      ),
      sales: detail.sales,
    };
  }

  /** 查订单 */
  async getOrder(params: {
    tenantId: string;
    userId: string;
    orderId?: string;
    status?: string;
  }): Promise<any> {
    if (params.orderId) {
      const order = await this.orderService.getOrder(
        params.orderId,
        params.userId,
      );
      return order;
    }
    const result = await this.orderService.listOrders({
      tenantId: params.tenantId,
      userId: params.userId,
      status: params.status,
      page: 1,
      pageSize: 10,
    });
    return result.list;
  }

  /** 查库存 */
  async getStock(params: { skuId: string }): Promise<any> {
    const available = await this.inventoryService.getAvailableStock(
      params.skuId,
    );
    const details = await this.inventoryService.getStockDetail(params.skuId);
    return {
      skuId: params.skuId,
      available,
      warehouses: details.map((d) => ({
        warehouseId: d.warehouseId,
        available: d.available,
        reserved: d.reserved,
      })),
    };
  }

  /** 查物流 */
  async getLogistics(params: { orderId: string }): Promise<any> {
    const shipment = await this.fulfillmentService.getShipmentByOrder(
      params.orderId,
    );
    if (!shipment) return null;
    const tracks = await this.fulfillmentService.listTracks(shipment.id);
    return {
      shipmentNo: shipment.shipmentNo,
      status: shipment.status,
      trackingNo: shipment.trackingNo,
      logisticsName: shipment.logisticsName,
      shippedAt: shipment.shippedAt,
      signedAt: shipment.signedAt,
      tracks: tracks.map((t) => ({
        context: t.context,
        location: t.location,
        occurredAt: t.occurredAt,
      })),
    };
  }

  /** 比价（同一 SPU 的各 SKU 价格） */
  async comparePrice(params: {
    tenantId: string;
    spuId: string;
  }): Promise<any> {
    const detail = await this.catalogService.getSpuDetail(
      params.spuId,
      params.tenantId,
    );
    const prices = (detail.skus ?? []).map((s: any) => ({
      skuId: s.id,
      name: s.name,
      specs: s.specs,
      price: s.price,
      stock: s.stock,
    }));
    const min = Math.min(...prices.map((p: any) => p.price));
    return {
      spuId: params.spuId,
      title: detail.title,
      minPrice: min,
      marketPrice: detail.marketPrice,
      options: prices,
    };
  }

  /** 查购物车 */
  async getCart(params: { userId: string }): Promise<any> {
    return this.cartService.getCart(params.userId);
  }

  /** 查可用优惠券 */
  async getCoupons(params: {
    tenantId: string;
    userId: string;
  }): Promise<any> {
    const list = await this.promotionService.listUserCoupons(
      params.tenantId,
      params.userId,
      'UNUSED',
    );
    return list.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
      amount: Number(c.amount) / 100,
      thresholdAmount: Number(c.thresholdAmount) / 100,
      discountRate: c.discountRate,
      expireAt: c.expireAt,
    }));
  }

  // ---------------------------------------------------- 写工具（提案）

  /** 加购提案 */
  async proposeAddToCart(params: {
    tenantId: string;
    userId: string;
    sessionId: string;
    items: Array<{ skuId: string; quantity: number; price?: number }>;
    traceId?: string;
  }): Promise<any> {
    // 价格护栏：SKU 必须在售，且以实时价格覆盖 Agent 传入价格
    const items: Array<{ skuId: string; quantity: number; price: number }> = [];
    for (const item of params.items) {
      const sku = await this.catalogService.getSku(item.skuId);
      if (!sku) {
        throw new BadRequestException(`SKU 不存在: ${item.skuId}`);
      }
      if (sku.status !== 'ACTIVE') {
        throw new BadRequestException(`商品已下架: ${sku.name}`);
      }
      items.push({
        skuId: item.skuId,
        quantity: item.quantity ?? 1,
        price: Number(sku.price),
      });
    }
    return this.proposalService.create({
      tenantId: params.tenantId,
      userId: params.userId,
      sessionId: params.sessionId,
      type: ProposalType.ADD_TO_CART,
      payload: { items },
      traceId: params.traceId,
    });
  }

  /** 领券提案 */
  async proposeClaimCoupon(params: {
    tenantId: string;
    userId: string;
    sessionId: string;
    couponId: string;
    name?: string;
    traceId?: string;
  }): Promise<any> {
    return this.proposalService.create({
      tenantId: params.tenantId,
      userId: params.userId,
      sessionId: params.sessionId,
      type: ProposalType.CLAIM_COUPON,
      payload: { couponId: params.couponId, name: params.name },
      traceId: params.traceId,
    });
  }

  /** 提交订单提案 */
  async proposeSubmitOrder(params: {
    tenantId: string;
    userId: string;
    sessionId: string;
    items: Array<{ skuId: string; quantity: number; price?: number }>;
    addressId?: string;
    couponId?: string;
    orderType?: string;
    traceId?: string;
  }): Promise<any> {
    // 价格护栏：以实时价格为准，忽略 Agent 传入的价格
    const items = [];
    for (const item of params.items) {
      const sku = await this.catalogService.getSku(item.skuId);
      if (!sku) {
        throw new BadRequestException(`SKU 不存在: ${item.skuId}`);
      }
      if (sku.status !== 'ACTIVE') {
        throw new BadRequestException(`商品已下架: ${sku.name}`);
      }
      items.push({
        skuId: item.skuId,
        quantity: item.quantity ?? 1,
        price: Number(sku.price),
        name: sku.name,
      });
    }
    return this.proposalService.create({
      tenantId: params.tenantId,
      userId: params.userId,
      sessionId: params.sessionId,
      type: ProposalType.SUBMIT_ORDER,
      payload: {
        items,
        addressId: params.addressId,
        couponId: params.couponId,
        orderType: params.orderType,
      },
      traceId: params.traceId,
    });
  }

  /** 退款提案 */
  async proposeRefund(params: {
    tenantId: string;
    userId: string;
    sessionId: string;
    orderId: string;
    amount: number;
    reason?: string;
    traceId?: string;
  }): Promise<any> {
    // 价格护栏：退款金额不得超过订单实付金额（分）
    const order = await this.orderService.getOrder(params.orderId, params.userId);
    const refundable = Math.round(Number(order.payAmount) * 100);
    const amount = params.amount > 0 ? Math.round(params.amount) : refundable;
    if (amount > refundable) {
      throw new BadRequestException('退款金额超出订单可退金额');
    }
    return this.proposalService.create({
      tenantId: params.tenantId,
      userId: params.userId,
      sessionId: params.sessionId,
      type: ProposalType.APPLY_REFUND,
      payload: {
        orderId: params.orderId,
        amount,
        reason: params.reason,
      },
      traceId: params.traceId,
    });
  }

  /** 取消订单提案 */
  async proposeCancelOrder(params: {
    tenantId: string;
    userId: string;
    sessionId: string;
    orderId: string;
    reason?: string;
    traceId?: string;
  }): Promise<any> {
    return this.proposalService.create({
      tenantId: params.tenantId,
      userId: params.userId,
      sessionId: params.sessionId,
      type: ProposalType.CANCEL_ORDER,
      payload: { orderId: params.orderId, reason: params.reason },
      traceId: params.traceId,
    });
  }
}
