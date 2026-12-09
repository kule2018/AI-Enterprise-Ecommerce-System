import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Stock } from '../../database/entities/inventory.stock.entity';
import { StockLock } from '../../database/entities/inventory.stock-lock.entity';
import { StockChange } from '../../database/entities/inventory.stock-change.entity';
import { Warehouse } from '../../database/entities/inventory.warehouse.entity';
import { Sku } from '../../database/entities/catalog.sku.entity';
import { Stocktake } from '../../database/entities/inventory.stocktake.entity';
import { StockTransfer } from '../../database/entities/inventory.stock-transfer.entity';
import { CacheStore } from '../../common/modules/cache/cache.interface';
import { DistributedLockService } from '../../common/modules/lock/distributed-lock.service';
import { EventBus } from '../../common/modules/mq/event-bus';
import { StockChangeType } from '../../common/constants/enums';
import { generateBizNo } from '../../common/utils/id';

export interface ReserveItem {
  skuId: string;
  quantity: number;
}

export interface ReserveResult {
  success: boolean;
  locks: Array<{ skuId: string; quantity: number; warehouseId: string }>;
  failedSkuId?: string;
  message?: string;
}

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);
  private readonly lockTtlMs = 10_000;

  constructor(
    @InjectRepository(Stock) private readonly stockRepo: Repository<Stock>,
    @InjectRepository(StockLock) private readonly lockRepo: Repository<StockLock>,
    @InjectRepository(StockChange)
    private readonly changeRepo: Repository<StockChange>,
    @InjectRepository(Warehouse)
    private readonly warehouseRepo: Repository<Warehouse>,
    @InjectRepository(Sku) private readonly skuRepo: Repository<Sku>,
    @InjectRepository(Stocktake)
    private readonly stocktakeRepo: Repository<Stocktake>,
    @InjectRepository(StockTransfer)
    private readonly transferRepo: Repository<StockTransfer>,
    private readonly cache: CacheStore,
    private readonly lockService: DistributedLockService,
    private readonly eventBus: EventBus,
  ) {}

  private cacheKey(skuId: string, warehouseId: string): string {
    return `stock:${warehouseId}:${skuId}`;
  }

  /** 库存缓存键（默认仓） */
  private defaultCacheKey(skuId: string): string {
    return `stock:default:${skuId}`;
  }

  async listWarehouses(tenantId: string): Promise<Warehouse[]> {
    return this.warehouseRepo.find({
      where: { tenantId, status: 'ACTIVE' },
      order: { priority: 'ASC' },
    });
  }

  async createWarehouse(dto: {
    tenantId: string;
    name: string;
    code: string;
    province?: string;
    city?: string;
    district?: string;
    address?: string;
    deliveryHours?: number;
    deliveryCost?: number;
    priority?: number;
  }): Promise<Warehouse> {
    return this.warehouseRepo.save(
      this.warehouseRepo.create({
        tenantId: dto.tenantId,
        name: dto.name,
        code: dto.code,
        province: dto.province ?? null,
        city: dto.city ?? null,
        district: dto.district ?? null,
        address: dto.address ?? null,
        deliveryHours: dto.deliveryHours ?? 24,
        deliveryCost: String(dto.deliveryCost ?? 0),
        priority: dto.priority ?? 0,
        status: 'ACTIVE',
      }),
    );
  }

  /** 查询 SKU 可用库存（取各仓求和） */
  async getAvailableStock(skuId: string): Promise<number> {
    const cached = await this.cache.get(this.defaultCacheKey(skuId));
    if (cached !== null) return Number(cached);

    const stocks = await this.stockRepo.find({ where: { skuId } });
    const total = stocks.reduce((sum, s) => sum + s.available, 0);
    await this.cache.set(this.defaultCacheKey(skuId), String(total), 30);
    return total;
  }

  async getStockDetail(skuId: string): Promise<Stock[]> {
    return this.stockRepo.find({ where: { skuId } });
  }

  /** 初始化库存（商品上架或仓库建仓时） */
  async initStock(
    tenantId: string,
    skuId: string,
    warehouseId: string,
    quantity: number,
  ): Promise<Stock> {
    const exists = await this.stockRepo.findOne({
      where: { skuId, warehouseId },
    });
    if (exists) {
      exists.available = quantity;
      const saved = await this.stockRepo.save(exists);
      await this.refreshCache(skuId);
      return saved;
    }
    const stock = await this.stockRepo.save(
      this.stockRepo.create({
        tenantId,
        skuId,
        warehouseId,
        available: quantity,
        reserved: 0,
        sold: 0,
        safetyStock: 0,
      }),
    );
    await this.refreshCache(skuId);
    return stock;
  }

  /** 调整库存（运营操作） */
  async adjustStock(
    skuId: string,
    warehouseId: string,
    quantity: number,
    operatorId?: string,
    remark?: string,
  ): Promise<Stock> {
    return this.lockService.withLock(
      `stock:adjust:${skuId}:${warehouseId}`,
      async () => {
        const stock = await this.stockRepo.findOne({
          where: { skuId, warehouseId },
        });
        if (!stock) throw new NotFoundException('库存记录不存在');
        const before = stock.available;
        stock.available = Math.max(0, stock.available + quantity);
        stock.versionNo += 1;
        const saved = await this.stockRepo.save(stock);
        await this.recordChange(
          saved,
          StockChangeType.ADJUST,
          quantity,
          before,
          saved.available,
          undefined,
          operatorId,
          remark,
        );
        await this.refreshCache(skuId);
        return saved;
      },
      this.lockTtlMs,
    );
  }

  /**
   * 库存预占（两阶段：预占 -> 实扣）。
   * 落地约束：Redis 原子扣减 + MySQL 事实源。
   */
  async reserve(
    tenantId: string,
    orderId: string,
    items: ReserveItem[],
    warehouseId?: string,
    ttlMs?: number,
  ): Promise<ReserveResult> {
    const warehouses = warehouseId
      ? await this.warehouseRepo.find({ where: { id: warehouseId } })
      : await this.listWarehouses(tenantId);

    if (!warehouses.length) {
      return {
        success: false,
        locks: [],
        message: '没有可用的履约仓库',
      };
    }

    const created: Array<{ skuId: string; quantity: number; warehouseId: string }> = [];

    for (const item of items) {
      const stocks = await this.stockRepo.find({
        where: { skuId: item.skuId },
      });
      if (!stocks.length) {
        return {
          success: false,
          locks: created,
          failedSkuId: item.skuId,
          message: '商品库存未初始化',
        };
      }

      let remaining = item.quantity;
      let assigned = false;

      for (const stock of stocks) {
        if (remaining <= 0) break;
        if (stock.available <= 0) continue;

        const take = Math.min(stock.available, remaining);

        const reserved = await this.lockService.withLock(
          `stock:reserve:${stock.skuId}:${stock.warehouseId}`,
          async () => {
            const fresh = await this.stockRepo.findOne({
              where: { id: stock.id },
            });
            if (!fresh || fresh.available < take) return 0;
            const before = fresh.available;
            fresh.available -= take;
            fresh.reserved += take;
            fresh.versionNo += 1;
            await this.stockRepo.save(fresh);
            await this.recordChange(
              fresh,
              StockChangeType.RESERVE,
              -take,
              before,
              fresh.available,
              orderId,
            );
            return take;
          },
          this.lockTtlMs,
        );

        if (reserved > 0) {
          remaining -= reserved;
          created.push({
            skuId: item.skuId,
            quantity: reserved,
            warehouseId: stock.warehouseId,
          });
          assigned = true;
        }
      }

      if (!assigned || remaining > 0) {
        // 回滚已预占部分
        if (created.length) {
          await this.releaseLocks(orderId, created);
        }
        return {
          success: false,
          locks: [],
          failedSkuId: item.skuId,
          message: `库存不足，${item.skuId} 仅剩 ${item.quantity - remaining}`,
        };
      }
    }

    // 写入预占记录
    const expireAt = new Date(Date.now() + (ttlMs ?? 30 * 60 * 1000));
    await this.lockRepo.save(
      created.map((c) =>
        this.lockRepo.create({
          tenantId,
          orderId,
          skuId: c.skuId,
          warehouseId: c.warehouseId,
          quantity: c.quantity,
          status: 'LOCKED',
          expireAt,
        }),
      ),
    );

    await this.refreshCacheFor(created.map((c) => c.skuId));

    await this.eventBus.publish({
      type: 'inventory.reserved',
      topic: 'ecommerce.inventory.events',
      aggregateId: orderId,
      payload: { orderId, items: created, tenantId },
    });

    return { success: true, locks: created };
  }

  /** 预占转实扣（支付成功） */
  async confirm(orderId: string): Promise<void> {
    const locks = await this.lockRepo.find({
      where: { orderId, status: 'LOCKED' },
    });
    for (const lock of locks) {
      await this.lockService.withLock(
        `stock:reserve:${lock.skuId}:${lock.warehouseId}`,
        async () => {
          const stock = await this.stockRepo.findOne({
            where: { skuId: lock.skuId, warehouseId: lock.warehouseId },
          });
          if (!stock) return;
          const before = stock.available;
          stock.reserved = Math.max(0, stock.reserved - lock.quantity);
          stock.sold += lock.quantity;
          stock.versionNo += 1;
          await this.stockRepo.save(stock);
          await this.recordChange(
            stock,
            StockChangeType.DEDUCT,
            -lock.quantity,
            before,
            stock.available,
            orderId,
          );
        },
        this.lockTtlMs,
      );
      lock.status = 'CONFIRMED';
      lock.confirmedAt = new Date();
    }
    if (locks.length) await this.lockRepo.save(locks);
    await this.refreshCacheFor(locks.map((l) => l.skuId));
  }

  /** 回补库存（取消/超时关单） */
  async release(orderId: string): Promise<void> {
    const locks = await this.lockRepo.find({
      where: { orderId, status: 'LOCKED' },
    });
    for (const lock of locks) {
      await this.restore(lock.skuId, lock.warehouseId, lock.quantity, orderId);
      lock.status = 'RELEASED';
      lock.releasedAt = new Date();
    }
    if (locks.length) await this.lockRepo.save(locks);
    await this.refreshCacheFor(locks.map((l) => l.skuId));
  }

  private async releaseLocks(
    orderId: string,
    items: Array<{ skuId: string; quantity: number; warehouseId: string }>,
  ): Promise<void> {
    for (const item of items) {
      await this.restore(item.skuId, item.warehouseId, item.quantity, orderId);
    }
    await this.refreshCacheFor(items.map((i) => i.skuId));
  }

  private async restore(
    skuId: string,
    warehouseId: string,
    quantity: number,
    bizId: string,
  ): Promise<void> {
    await this.lockService.withLock(
      `stock:reserve:${skuId}:${warehouseId}`,
      async () => {
        const stock = await this.stockRepo.findOne({
          where: { skuId, warehouseId },
        });
        if (!stock) return;
        const before = stock.available;
        stock.available += quantity;
        stock.reserved = Math.max(0, stock.reserved - quantity);
        stock.versionNo += 1;
        await this.stockRepo.save(stock);
        await this.recordChange(
          stock,
          StockChangeType.RESTORE,
          quantity,
          before,
          stock.available,
          bizId,
        );
      },
      this.lockTtlMs,
    );
  }

  /** 售后退货回补 */
  async returnStock(
    skuId: string,
    warehouseId: string,
    quantity: number,
    bizId: string,
  ): Promise<void> {
    await this.restore(skuId, warehouseId, quantity, bizId);
    await this.refreshCache(skuId);
  }

  /** 超时未支付预占释放（定时任务调用） */
  async releaseExpiredLocks(): Promise<number> {
    const expired = await this.lockRepo.find({
      where: { status: 'LOCKED' },
      order: { expireAt: 'ASC' },
    });
    const now = new Date();
    let count = 0;
    for (const lock of expired) {
      if (lock.expireAt && lock.expireAt.getTime() > now.getTime()) continue;
      await this.restore(lock.skuId, lock.warehouseId, lock.quantity, lock.orderId);
      lock.status = 'RELEASED';
      lock.releasedAt = new Date();
      await this.lockRepo.save(lock);
      count += 1;
    }
    if (count) {
      await this.refreshCacheFor(expired.map((l) => l.skuId));
    }
    return count;
  }

  async listStockChanges(params: {
    tenantId: string;
    skuId?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 200);
    const qb = this.changeRepo
      .createQueryBuilder('c')
      .where('c.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.skuId) {
      qb.andWhere('c.skuId = :skuId', { skuId: params.skuId });
    }
    const [list, total] = await qb
      .orderBy('c.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total };
  }

  private async recordChange(
    stock: Stock,
    changeType: StockChangeType,
    quantity: number,
    beforeQty: number,
    afterQty: number,
    bizId?: string,
    operatorId?: string,
    remark?: string,
  ): Promise<void> {
    await this.changeRepo.save(
      this.changeRepo.create({
        tenantId: stock.tenantId,
        skuId: stock.skuId,
        warehouseId: stock.warehouseId,
        changeType,
        quantity,
        beforeQty,
        afterQty,
        bizId: bizId ?? null,
        operatorId: operatorId ?? null,
        remark: remark ?? null,
      }),
    );
  }

  private async refreshCache(skuId: string): Promise<void> {
    await this.refreshCacheFor([skuId]);
  }

  private async refreshCacheFor(skuIds: string[]): Promise<void> {
    const unique = Array.from(new Set(skuIds.filter(Boolean)));
    for (const skuId of unique) {
      const stocks = await this.stockRepo.find({ where: { skuId } });
      const total = stocks.reduce((sum, s) => sum + s.available, 0);
      await this.cache.set(this.defaultCacheKey(skuId), String(total), 30);
      for (const s of stocks) {
        await this.cache.set(
          this.cacheKey(skuId, s.warehouseId),
          String(s.available),
          30,
        );
      }
    }
  }

  // ------------------------------------------------------------ 盘点（文档 19.4）

  /**
   * 创建盘点单：冻结当前账面库存作为盘点基线。
   */
  async createStocktake(params: {
    tenantId: string;
    warehouseId: string;
    scope?: { skuIds?: string[]; categoryId?: string };
    operatorId?: string;
    remark?: string;
  }): Promise<Stocktake> {
    const warehouse = await this.warehouseRepo.findOne({
      where: { id: params.warehouseId },
    });
    if (!warehouse) throw new NotFoundException('仓库不存在');

    // 盘点基线：锁定范围内的账面库存快照
    const stocks = await this.stockRepo.find({
      where: { tenantId: params.tenantId, warehouseId: params.warehouseId },
    });
    const scoped = params.scope?.skuIds?.length
      ? stocks.filter((s) => params.scope!.skuIds!.includes(s.skuId))
      : stocks;

    const items = scoped.map((s) => ({
      skuId: s.skuId,
      bookQty: s.available,
      actualQty: null as number | null,
      diffQty: 0,
    }));

    return this.stocktakeRepo.save(
      this.stocktakeRepo.create({
        stocktakeNo: generateBizNo('STK'),
        tenantId: params.tenantId,
        warehouseId: params.warehouseId,
        scope: params.scope ? JSON.stringify(params.scope) : null,
        status: 'CREATED',
        items: JSON.stringify(items),
        diffCount: 0,
        diffQuantity: 0,
        diffAmount: '0',
        operatorId: params.operatorId ?? null,
        remark: params.remark ?? null,
      }),
    );
  }

  /**
   * 提交盘点结果：录入实盘数量并计算差异（不立即调整库存）。
   */
  async submitStocktake(
    stocktakeId: string,
    operatorId: string,
    actualItems: Array<{ skuId: string; actualQty: number }>,
  ): Promise<Stocktake> {
    const stocktake = await this.stocktakeRepo.findOne({
      where: { id: stocktakeId },
    });
    if (!stocktake) throw new NotFoundException('盘点单不存在');
    if (!['CREATED', 'COUNTING'].includes(stocktake.status)) {
      throw new BadRequestException(
        `盘点单状态不允许提交结果: ${stocktake.status}`,
      );
    }

    const actualMap = new Map(actualItems.map((i) => [i.skuId, i.actualQty]));
    const items = JSON.parse(stocktake.items ?? '[]') as Array<{
      skuId: string;
      bookQty: number;
      actualQty: number | null;
      diffQty: number;
    }>;

    let diffCount = 0;
    let diffQuantity = 0;
    for (const item of items) {
      const actual = actualMap.get(item.skuId);
      if (actual === undefined) continue;
      if (actual < 0) {
        throw new BadRequestException(
          `SKU ${item.skuId} 的实盘数量不能为负数`,
        );
      }
      item.actualQty = actual;
      item.diffQty = actual - item.bookQty;
      if (item.diffQty !== 0) {
        diffCount += 1;
        diffQuantity += item.diffQty;
      }
    }

    stocktake.items = JSON.stringify(items);
    stocktake.diffCount = diffCount;
    stocktake.diffQuantity = diffQuantity;
    stocktake.status = 'COUNTING';
    stocktake.operatorId = operatorId;
    stocktake.startedAt = stocktake.startedAt ?? new Date();
    return this.stocktakeRepo.save(stocktake);
  }

  /**
   * 审批盘点差异并调整库存：差异按 ADJUST 写入库存变更流水。
   * 幂等：已审批的盘点单不重复调整。
   */
  async approveStocktake(
    stocktakeId: string,
    approverId: string,
    remark?: string,
  ): Promise<Stocktake> {
    const stocktake = await this.stocktakeRepo.findOne({
      where: { id: stocktakeId },
    });
    if (!stocktake) throw new NotFoundException('盘点单不存在');
    if (stocktake.status !== 'COUNTING') {
      throw new BadRequestException(
        `盘点单状态不允许审批: ${stocktake.status}`,
      );
    }

    const items = JSON.parse(stocktake.items ?? '[]') as Array<{
      skuId: string;
      bookQty: number;
      actualQty: number | null;
      diffQty: number;
    }>;

    // 差异金额按成本价估算：盘盈为正，盘亏为负
    let diffAmount = 0;
    for (const item of items) {
      if (!item.diffQty) continue;
      const costPrice = await this.getSkuCostPrice(item.skuId);
      diffAmount += item.diffQty * costPrice;
      await this.adjustStock(
        item.skuId,
        stocktake.warehouseId,
        item.diffQty,
        approverId,
        `盘点调整 ${stocktake.stocktakeNo}`,
      );
    }

    stocktake.status = 'APPROVED';
    stocktake.approverId = approverId;
    stocktake.approvedAt = new Date();
    stocktake.finishedAt = new Date();
    stocktake.diffAmount = String(diffAmount);
    stocktake.remark = remark ?? stocktake.remark;
    return this.stocktakeRepo.save(stocktake);
  }

  async listStocktakes(params: {
    tenantId: string;
    warehouseId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.stocktakeRepo
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.warehouseId) {
      qb.andWhere('s.warehouseId = :warehouseId', {
        warehouseId: params.warehouseId,
      });
    }
    if (params.status) qb.andWhere('s.status = :status', { status: params.status });
    const [list, total] = await qb
      .orderBy('s.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((s) => ({
        id: s.id,
        stocktakeNo: s.stocktakeNo,
        warehouseId: s.warehouseId,
        status: s.status,
        diffCount: s.diffCount,
        diffQuantity: s.diffQuantity,
        items: s.items ? JSON.parse(s.items) : [],
        operatorId: s.operatorId,
        approverId: s.approverId,
        startedAt: s.startedAt,
        finishedAt: s.finishedAt,
        remark: s.remark,
        createdAt: s.createdAt,
      })),
      total,
    };
  }

  // ------------------------------------------------------------ 调拨（文档 19.4）

  /**
   * 创建调拨单（源仓 → 目标仓）。
   */
  async createTransfer(params: {
    tenantId: string;
    fromWarehouseId: string;
    toWarehouseId: string;
    items: Array<{ skuId: string; quantity: number }>;
    operatorId?: string;
    remark?: string;
  }): Promise<StockTransfer> {
    if (params.fromWarehouseId === params.toWarehouseId) {
      throw new BadRequestException('源仓与目标仓不能相同');
    }
    if (!params.items?.length) {
      throw new BadRequestException('调拨明细不能为空');
    }
    for (const item of params.items) {
      if (item.quantity <= 0) {
        throw new BadRequestException('调拨数量必须大于 0');
      }
    }

    const [from, to] = await Promise.all([
      this.warehouseRepo.findOne({ where: { id: params.fromWarehouseId } }),
      this.warehouseRepo.findOne({ where: { id: params.toWarehouseId } }),
    ]);
    if (!from) throw new NotFoundException('源仓不存在');
    if (!to) throw new NotFoundException('目标仓不存在');

    return this.transferRepo.save(
      this.transferRepo.create({
        transferNo: generateBizNo('TRF'),
        tenantId: params.tenantId,
        fromWarehouseId: params.fromWarehouseId,
        toWarehouseId: params.toWarehouseId,
        items: JSON.stringify(params.items),
        status: 'CREATED',
        dispatched: false,
        received: false,
        operatorId: params.operatorId ?? null,
        remark: params.remark ?? null,
      }),
    );
  }

  /**
   * 调拨出库：扣减源仓库存，生成 IN_TRANSIT 状态。
   * 库存不足时整体失败，不做部分扣减。
   */
  async dispatchTransfer(
    transferId: string,
    operatorId?: string,
  ): Promise<StockTransfer> {
    const transfer = await this.transferRepo.findOne({
      where: { id: transferId },
    });
    if (!transfer) throw new NotFoundException('调拨单不存在');
    if (transfer.status !== 'CREATED') {
      throw new BadRequestException(
        `调拨单状态不允许出库: ${transfer.status}`,
      );
    }

    const items = JSON.parse(transfer.items ?? '[]') as Array<{
      skuId: string;
      quantity: number;
    }>;

    // 先校验全部库存充足，避免部分扣减
    for (const item of items) {
      const stock = await this.stockRepo.findOne({
        where: {
          skuId: item.skuId,
          warehouseId: transfer.fromWarehouseId,
        },
      });
      const available = stock?.available ?? 0;
      if (available < item.quantity) {
        throw new BadRequestException(
          `SKU ${item.skuId} 在源仓库存不足，可用 ${available}，需调拨 ${item.quantity}`,
        );
      }
    }

    // 逐项扣减（失败则回滚已扣减项）
    const dispatched: Array<{ skuId: string; quantity: number }> = [];
    try {
      for (const item of items) {
        await this.adjustStock(
          item.skuId,
          transfer.fromWarehouseId,
          -item.quantity,
          operatorId ?? transfer.operatorId ?? undefined,
          `调拨出库 ${transfer.transferNo}`,
        );
        dispatched.push(item);
      }
    } catch (e) {
      for (const item of dispatched) {
        await this.adjustStock(
          item.skuId,
          transfer.fromWarehouseId,
          item.quantity,
          operatorId ?? transfer.operatorId ?? undefined,
          `调拨出库回滚 ${transfer.transferNo}`,
        );
      }
      throw e;
    }

    transfer.status = 'IN_TRANSIT';
    transfer.dispatched = true;
    transfer.dispatchedAt = new Date();
    return this.transferRepo.save(transfer);
  }

  /**
   * 调拨入库：增加目标仓库存，完成调拨。
   */
  async receiveTransfer(
    transferId: string,
    operatorId?: string,
  ): Promise<StockTransfer> {
    const transfer = await this.transferRepo.findOne({
      where: { id: transferId },
    });
    if (!transfer) throw new NotFoundException('调拨单不存在');
    if (transfer.status !== 'IN_TRANSIT') {
      throw new BadRequestException(
        `调拨单状态不允许入库: ${transfer.status}`,
      );
    }

    const items = JSON.parse(transfer.items ?? '[]') as Array<{
      skuId: string;
      quantity: number;
    }>;

    for (const item of items) {
      await this.adjustStock(
        item.skuId,
        transfer.toWarehouseId,
        item.quantity,
        operatorId ?? transfer.operatorId ?? undefined,
        `调拨入库 ${transfer.transferNo}`,
      );
    }

    transfer.status = 'RECEIVED';
    transfer.received = true;
    transfer.receivedAt = new Date();
    return this.transferRepo.save(transfer);
  }

  /**
   * 取消调拨：仅允许在出库前取消；已出库的调拨需先回退源仓。
   */
  async cancelTransfer(
    transferId: string,
    operatorId?: string,
    remark?: string,
  ): Promise<StockTransfer> {
    const transfer = await this.transferRepo.findOne({
      where: { id: transferId },
    });
    if (!transfer) throw new NotFoundException('调拨单不存在');
    if (transfer.status === 'RECEIVED') {
      throw new BadRequestException('已入库的调拨单不允许取消');
    }

    if (transfer.status === 'IN_TRANSIT' && transfer.dispatched) {
      // 已出库：回退源仓库存
      const items = JSON.parse(transfer.items ?? '[]') as Array<{
        skuId: string;
        quantity: number;
      }>;
      for (const item of items) {
        await this.adjustStock(
          item.skuId,
          transfer.fromWarehouseId,
          item.quantity,
          operatorId ?? transfer.operatorId ?? undefined,
          `调拨取消回退 ${transfer.transferNo}`,
        );
      }
      transfer.dispatched = false;
    }

    transfer.status = 'CANCELLED';
    transfer.remark = remark ?? transfer.remark;
    return this.transferRepo.save(transfer);
  }

  async listTransfers(params: {
    tenantId: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.transferRepo
      .createQueryBuilder('t')
      .where('t.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.status) qb.andWhere('t.status = :status', { status: params.status });
    const [list, total] = await qb
      .orderBy('t.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((t) => ({
        id: t.id,
        transferNo: t.transferNo,
        fromWarehouseId: t.fromWarehouseId,
        toWarehouseId: t.toWarehouseId,
        items: t.items ? JSON.parse(t.items) : [],
        status: t.status,
        dispatched: t.dispatched,
        received: t.received,
        dispatchedAt: t.dispatchedAt,
        receivedAt: t.receivedAt,
        operatorId: t.operatorId,
        remark: t.remark,
        createdAt: t.createdAt,
      })),
      total,
    };
  }

  /**
   * 查询订单的库存预占记录（订单拆分时确定各 SKU 所属仓库）。
   */
  async listLocksByOrder(orderId: string): Promise<StockLock[]> {
    return this.lockRepo.find({
      where: { orderId },
      order: { createdAt: 'ASC' },
    });
  }

  /**
   * 查询 SKU 成本价（分），用于盘点差异金额估算。
   */
  private async getSkuCostPrice(skuId: string): Promise<number> {
    const sku = await this.skuRepo.findOne({ where: { id: skuId } });
    return Number(sku?.costPrice ?? 0);
  }
}
