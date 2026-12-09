import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, In } from 'typeorm';
import { Merchant } from '../../database/entities/merchant.merchant.entity';
import { Order } from '../../database/entities/order.order.entity';
import { OrderItem } from '../../database/entities/order.order-item.entity';
import { Spu } from '../../database/entities/catalog.spu.entity';
import { Settlement } from '../../database/entities/b2b.settlement.entity';
import { AfterSale } from '../../database/entities/aftersale.after-sale.entity';
import { OrderStatus } from '../../common/constants/enums';

/**
 * 商家/供应商服务（文档 11.3）：
 * 入驻审核、商品管理、订单履约、售后协同、供应商工作台经营数据。
 */
@Injectable()
export class MerchantService {
  private readonly logger = new Logger(MerchantService.name);

  constructor(
    @InjectRepository(Merchant)
    private readonly merchantRepo: Repository<Merchant>,
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly itemRepo: Repository<OrderItem>,
    @InjectRepository(Spu) private readonly spuRepo: Repository<Spu>,
    @InjectRepository(Settlement)
    private readonly settlementRepo: Repository<Settlement>,
    @InjectRepository(AfterSale)
    private readonly afterSaleRepo: Repository<AfterSale>,
  ) {}

  // ------------------------------------------------------------ 入驻

  async apply(params: {
    tenantId: string;
    userId: string;
    name: string;
    code?: string;
    contactName?: string;
    contactPhone?: string;
    qualifications?: any;
  }): Promise<Merchant> {
    const exists = await this.merchantRepo.findOne({
      where: { tenantId: params.tenantId, userId: params.userId },
    });
    if (exists && exists.auditStatus === 'APPROVED') {
      throw new BadRequestException('已入驻，无需重复申请');
    }
    const payload = this.merchantRepo.create({
      tenantId: params.tenantId,
      userId: params.userId,
      name: params.name,
      code: params.code ?? null,
      contactName: params.contactName ?? null,
      contactPhone: params.contactPhone ?? null,
      qualifications: params.qualifications
        ? JSON.stringify(params.qualifications)
        : null,
      auditStatus: 'PENDING',
      status: 'ACTIVE',
    });
    if (exists) {
      Object.assign(exists, payload, { id: exists.id });
      return this.merchantRepo.save(exists);
    }
    return this.merchantRepo.save(payload);
  }

  async audit(
    id: string,
    auditorId: string,
    approved: boolean,
    remark?: string,
  ): Promise<Merchant> {
    const merchant = await this.merchantRepo.findOne({ where: { id } });
    if (!merchant) throw new NotFoundException('商家不存在');
    if (merchant.auditStatus !== 'PENDING') {
      throw new BadRequestException(`入驻申请已处理: ${merchant.auditStatus}`);
    }
    merchant.auditStatus = approved ? 'APPROVED' : 'REJECTED';
    merchant.auditorId = auditorId;
    merchant.auditedAt = new Date();
    merchant.auditRemark = remark ?? null;
    return this.merchantRepo.save(merchant);
  }

  async listMerchants(params: {
    tenantId: string;
    auditStatus?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.merchantRepo
      .createQueryBuilder('m')
      .where('m.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.auditStatus) {
      qb.andWhere('m.auditStatus = :auditStatus', {
        auditStatus: params.auditStatus,
      });
    }
    const [list, total] = await qb
      .orderBy('m.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((m) => ({
        id: m.id,
        name: m.name,
        code: m.code,
        contactName: m.contactName,
        contactPhone: m.contactPhone,
        auditStatus: m.auditStatus,
        auditRemark: m.auditRemark,
        commissionRate: m.commissionRate,
        createdAt: m.createdAt,
      })),
      total,
    };
  }

  async getMerchant(id: string): Promise<Merchant> {
    const merchant = await this.merchantRepo.findOne({ where: { id } });
    if (!merchant) throw new NotFoundException('商家不存在');
    return merchant;
  }

  async getMerchantByUser(userId: string): Promise<Merchant | null> {
    return this.merchantRepo.findOne({
      where: { userId, auditStatus: 'APPROVED' },
    });
  }

  // ---------------------------------------------------- 供应商工作台

  /** 经营数据：订单汇总、GMV、商品数、结算、售后 */
  async workbench(params: {
    tenantId: string;
    merchantId: string;
    days?: number;
  }): Promise<any> {
    const days = params.days ?? 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const products = await this.spuRepo.find({
      where: { tenantId: params.tenantId, merchantId: params.merchantId },
    });

    // 商家的订单：包含其商品明细的订单
    const allItems = await this.itemRepo.find({
      where: { spuId: In(products.map((p) => p.id)) },
    });
    const orderIds = Array.from(new Set(allItems.map((i) => i.orderId)));
    const orders = orderIds.length
      ? await this.orderRepo.find({
          where: {
            id: In(orderIds),
            createdAt: Between(since, new Date()),
          },
        })
      : [];

    const effectiveOrders = orders.filter(
      (o) =>
        o.status !== OrderStatus.CANCELLED &&
        o.status !== OrderStatus.CLOSED,
    );
    const gmv = effectiveOrders.reduce(
      (sum, o) => sum + Number(o.payAmount),
      0,
    );

    const settlements = await this.settlementRepo.find({
      where: { merchantId: params.merchantId },
      order: { createdAt: 'DESC' },
      take: 10,
    });

    const afterSales = await this.afterSaleRepo.find({
      where: { tenantId: params.tenantId },
      order: { createdAt: 'DESC' },
      take: 10,
    });

    // 待处理订单（商家维度）
    const pendingOrders = effectiveOrders.filter(
      (o) => o.status === OrderStatus.PAID,
    );

    return {
      metrics: {
        productCount: products.length,
        onSaleCount: products.filter((p) => p.status === 'ON_SALE').length,
        orderCount: effectiveOrders.length,
        pendingOrderCount: pendingOrders.length,
        gmv: gmv / 100,
        avgOrderValue:
          effectiveOrders.length > 0
            ? Number((gmv / effectiveOrders.length / 100).toFixed(2))
            : 0,
      },
      recentOrders: effectiveOrders.slice(0, 10).map((o) => ({
        id: o.id,
        orderNo: o.orderNo,
        status: o.status,
        payAmount: Number(o.payAmount) / 100,
        createdAt: o.createdAt,
      })),
      settlements: settlements.map((s) => ({
        id: s.id,
        settlementNo: s.settlementNo,
        settleAmount: Number(s.settleAmount) / 100,
        commissionAmount: Number(s.commissionAmount) / 100,
        status: s.status,
        periodStart: s.periodStart,
        periodEnd: s.periodEnd,
      })),
      afterSales: afterSales.map((a) => ({
        id: a.id,
        afterSaleNo: a.afterSaleNo,
        orderId: a.orderId,
        status: a.status,
        refundAmount: Number(a.refundAmount) / 100,
        createdAt: a.createdAt,
      })),
    };
  }

  /**
   * 商家商品列表（文档 11.3：商家工作台商品管理）。
   */
  async listMerchantProducts(params: {
    tenantId: string;
    merchantId: string;
    keyword?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.spuRepo
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: params.tenantId })
      .andWhere('s.merchantId = :merchantId', {
        merchantId: params.merchantId,
      });
    if (params.keyword) {
      qb.andWhere('s.title LIKE :kw', { kw: `%${params.keyword}%` });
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
        title: s.title,
        subTitle: s.subTitle,
        merchantId: s.merchantId,
        categoryId: s.categoryId,
        brandId: s.brandId,
        minPrice: Number(s.minPrice) / 100,
        marketPrice: Number(s.marketPrice) / 100,
        sales: s.sales,
        auditStatus: s.auditStatus,
        status: s.status,
        images: s.images ? JSON.parse(s.images) : [],
        publishedAt: s.publishedAt,
        createdAt: s.createdAt,
      })),
      total,
    };
  }

  /**
   * 商家商品上下架（仅限自己的商品）。
   */
  async changeProductStatus(
    tenantId: string,
    merchantId: string,
    spuId: string,
    status: string,
  ): Promise<any> {
    const spu = await this.spuRepo.findOne({ where: { id: spuId } });
    if (!spu) throw new NotFoundException('商品不存在');
    if (spu.tenantId !== tenantId || spu.merchantId !== merchantId) {
      throw new BadRequestException('无权操作该商品');
    }
    if (!['ON_SALE', 'OFF_SALE'].includes(status)) {
      throw new BadRequestException(`不支持的商品状态: ${status}`);
    }
    if (spu.auditStatus !== 'APPROVED') {
      throw new BadRequestException('商品尚未通过审核，不能上架');
    }
    spu.status = status;
    if (status === 'ON_SALE' && !spu.publishedAt) {
      spu.publishedAt = new Date();
    }
    const saved = await this.spuRepo.save(spu);
    return {
      id: saved.id,
      title: saved.title,
      status: saved.status,
      publishedAt: saved.publishedAt,
    };
  }

  /**
   * 商家可发货订单：订单中含该商家商品且处于待发货状态。
   */
  async listMerchantShippableOrders(params: {
    tenantId: string;
    merchantId: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const products = await this.spuRepo.find({
      where: { tenantId: params.tenantId, merchantId: params.merchantId },
    });
    if (!products.length) return { list: [], total: 0 };
    const items = await this.itemRepo.find({
      where: { spuId: In(products.map((p) => p.id)) },
    });
    const orderIds = Array.from(new Set(items.map((i) => i.orderId)));
    if (!orderIds.length) return { list: [], total: 0 };

    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.orderRepo
      .createQueryBuilder('o')
      .where('o.id IN (:...ids)', { ids: orderIds })
      .andWhere('o.status = :status', { status: OrderStatus.PAID });
    const [list, total] = await qb
      .orderBy('o.createdAt', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    const result = [];
    for (const o of list) {
      const orderItems = await this.itemRepo.find({
        where: { orderId: o.id, spuId: In(products.map((p) => p.id)) },
      });
      result.push({
        id: o.id,
        orderNo: o.orderNo,
        status: o.status,
        payAmount: Number(o.payAmount) / 100,
        receiverName: o.receiverName,
        receiverPhone: o.receiverPhone,
        receiverAddress: o.receiverAddress,
        itemCount: orderItems.reduce((sum, i) => sum + i.quantity, 0),
        items: orderItems.map((i) => ({
          orderItemId: i.id,
          skuId: i.skuId,
          productName: i.productName,
          skuName: i.skuName,
          quantity: i.quantity,
        })),
        createdAt: o.createdAt,
      });
    }
    return { list: result, total };
  }

  /** 商家可管理的订单（含其商品） */
  async listMerchantOrders(params: {
    tenantId: string;
    merchantId: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const products = await this.spuRepo.find({
      where: { tenantId: params.tenantId, merchantId: params.merchantId },
    });
    if (!products.length) {
      return { list: [], total: 0 };
    }
    const items = await this.itemRepo.find({
      where: { spuId: In(products.map((p) => p.id)) },
    });
    const orderIds = Array.from(new Set(items.map((i) => i.orderId)));
    if (!orderIds.length) return { list: [], total: 0 };

    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.orderRepo
      .createQueryBuilder('o')
      .where('o.id IN (:...ids)', { ids: orderIds });
    if (params.status) {
      qb.andWhere('o.status = :status', { status: params.status });
    }
    const [list, total] = await qb
      .orderBy('o.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((o) => ({
        id: o.id,
        orderNo: o.orderNo,
        status: o.status,
        payAmount: Number(o.payAmount) / 100,
        createdAt: o.createdAt,
      })),
      total,
    };
  }
}
