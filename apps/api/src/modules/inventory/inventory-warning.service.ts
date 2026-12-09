import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Sku } from '../../database/entities/catalog.sku.entity';
import { Stock } from '../../database/entities/inventory.stock.entity';
import { Warehouse } from '../../database/entities/inventory.warehouse.entity';
import { Order } from '../../database/entities/order.order.entity';
import { OrderItem } from '../../database/entities/order.order-item.entity';
import { addMoney, subMoney } from '../../common/utils/money';
import { OrderStatus } from '../../common/constants/enums';

export interface WarningItem {
  skuId: string;
  skuName: string;
  specs: string | null;
  warehouseId: string;
  warehouseName: string;
  available: number;
  safetyStock: number;
  warningStock: number;
  gap: number;
  level: 'WARN' | 'CRITICAL';
}

/**
 * 库存预警与补货建议（文档 19.3）。
 *
 * safetyStock（安全库存）与 warningStock（预警库存）双阈值：
 * 可用库存低于预警线触发补货提醒，低于安全线触发强提醒。
 */
@Injectable()
export class InventoryWarningService {
  private readonly logger = new Logger(InventoryWarningService.name);
  private readonly leadTimeDays = 7;

  constructor(
    @InjectRepository(Sku) private readonly skuRepo: Repository<Sku>,
    @InjectRepository(Stock) private readonly stockRepo: Repository<Stock>,
    @InjectRepository(Warehouse)
    private readonly warehouseRepo: Repository<Warehouse>,
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly itemRepo: Repository<OrderItem>,
  ) {}

  /**
   * 预警列表。
   * 阈值优先级：Stock.safetyStock > Sku.safetyStock；warningStock 只有 SKU 有。
   */
  async listWarnings(params: {
    tenantId: string;
    level?: 'WARN' | 'CRITICAL';
    page?: number;
    pageSize?: number;
  }): Promise<{ list: WarningItem[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const stocks = await this.stockRepo.find({ where: { tenantId: params.tenantId } });
    if (!stocks.length) return { list: [], total: 0 };

    const skus = await this.skuRepo.find({
      where: { id: In(stocks.map((s) => s.skuId)) },
    });
    const warehouses = await this.warehouseRepo.find({
      where: { tenantId: params.tenantId },
    });
    const skuMap = new Map(skus.map((s) => [s.id, s]));
    const warehouseMap = new Map(warehouses.map((w) => [w.id, w]));

    const all: WarningItem[] = [];
    for (const stock of stocks) {
      const sku = skuMap.get(stock.skuId);
      if (!sku) continue;
      const safetyStock = stock.safetyStock > 0 ? stock.safetyStock : sku.safetyStock;
      const warningStock = sku.warningStock;
      if (warningStock <= 0 && safetyStock <= 0) continue;
      if (stock.available >= warningStock) continue;

      const level: 'WARN' | 'CRITICAL' =
        stock.available < safetyStock ? 'CRITICAL' : 'WARN';
      all.push({
        skuId: stock.skuId,
        skuName: sku.name,
        specs: sku.specs,
        warehouseId: stock.warehouseId,
        warehouseName: warehouseMap.get(stock.warehouseId)?.name ?? stock.warehouseId,
        available: stock.available,
        safetyStock,
        warningStock,
        gap: Math.max(0, subMoney(safetyStock || warningStock, stock.available)),
        level,
      });
    }

    const filtered = params.level ? all.filter((w) => w.level === params.level) : all;
    const total = filtered.length;
    const list = filtered.slice((page - 1) * pageSize, page * pageSize);
    return { list, total };
  }

  /** 预警汇总 */
  async getWarningSummary(tenantId: string): Promise<{
    warnCount: number;
    criticalCount: number;
    totalSkuCount: number;
  }> {
    const result = await this.listWarnings({ tenantId, page: 1, pageSize: 100000 });
    return {
      warnCount: result.list.filter((w) => w.level === 'WARN').length,
      criticalCount: result.list.filter((w) => w.level === 'CRITICAL').length,
      totalSkuCount: new Set(result.list.map((w) => w.skuId)).size,
    };
  }

  /**
   * 补货建议：安全库存 + 日均销量 × 提前期 − 可用量 − 在途量。
   * 销量统计窗口默认 30 天；当前无采购单实体，在途量记 0。
   * 注意：这里统计的是件数（整数），不是金额，不涉及浮点金额。
   */
  async suggestReplenishment(params: {
    tenantId: string;
    skuId?: string;
    warehouseId?: string;
    lookbackDays?: number;
  }): Promise<any[]> {
    const lookbackDays = params.lookbackDays ?? 30;
    const since = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000);
    const validOrders = await this.orderRepo
      .createQueryBuilder('o')
      .where('o.tenantId = :tenantId', { tenantId: params.tenantId })
      .andWhere('o.createdAt >= :since', { since })
      .andWhere('o.status IN (:...statuses)', {
        statuses: [
          OrderStatus.PAID,
          OrderStatus.PENDING_FULFILLMENT,
          OrderStatus.FULFILLED,
          OrderStatus.SHIPPED,
          OrderStatus.RECEIVED,
          OrderStatus.COMPLETED,
        ],
      })
      .getMany();

    if (!validOrders.length) return [];
    const items = await this.itemRepo.find({
      where: { orderId: In(validOrders.map((o) => o.id)) },
    });

    const soldBySku = new Map<string, number>();
    for (const item of items) {
      if (!item.skuId) continue;
      if (params.skuId && item.skuId !== params.skuId) continue;
      soldBySku.set(item.skuId, addMoney(soldBySku.get(item.skuId) ?? 0, item.quantity));
    }

    const stocks = await this.stockRepo.find({
      where: params.warehouseId
        ? { tenantId: params.tenantId, warehouseId: params.warehouseId }
        : { tenantId: params.tenantId },
    });
    const skus = await this.skuRepo.find({
      where: { id: In(Array.from(soldBySku.keys())) },
    });
    const skuMap = new Map(skus.map((s) => [s.id, s]));

    const suggestions: any[] = [];
    for (const stock of stocks) {
      const sold = soldBySku.get(stock.skuId) ?? 0;
      if (!sold) continue;
      const sku = skuMap.get(stock.skuId);
      if (!sku) continue;
      const safetyStock = stock.safetyStock > 0 ? stock.safetyStock : sku.safetyStock;
      const dailySales = Math.round((sold / lookbackDays) * 100) / 100;
      const inTransit = 0;
      const suggestQty = Math.max(
        0,
        Math.round(safetyStock + dailySales * this.leadTimeDays - stock.available - inTransit),
      );
      if (suggestQty <= 0) continue;
      suggestions.push({
        skuId: stock.skuId,
        skuName: sku.name,
        warehouseId: stock.warehouseId,
        available: stock.available,
        safetyStock,
        warningStock: sku.warningStock,
        avgDailySales: dailySales,
        leadTimeDays: this.leadTimeDays,
        inTransitAmount: inTransit,
        suggestQty,
        level: stock.available < safetyStock ? 'CRITICAL' : 'WARN',
      });
    }
    return suggestions.sort((a, b) => b.suggestQty - a.suggestQty);
  }
}
