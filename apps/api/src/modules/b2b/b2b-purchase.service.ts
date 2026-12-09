import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import * as XLSX from 'xlsx';
import { FavoriteList } from '../../database/entities/b2b.favorite-list.entity';
import { FavoriteItem } from '../../database/entities/b2b.favorite-item.entity';
import { Inquiry } from '../../database/entities/b2b.inquiry.entity';
import { Quotation } from '../../database/entities/b2b.quotation.entity';
import { Invoice } from '../../database/entities/b2b.invoice.entity';
import { InvoiceProfile } from '../../database/entities/b2b.invoice-profile.entity';
import { Contract } from '../../database/entities/b2b.contract.entity';
import { Receivable } from '../../database/entities/billing.receivable.entity';
import { User } from '../../database/entities/user.user.entity';
import { Sku } from '../../database/entities/catalog.sku.entity';
import { Spu } from '../../database/entities/catalog.spu.entity';
import { CatalogService } from '../catalog/catalog.service';
import { CartService } from '../cart/cart.service';
import { OrderService } from '../order/order.service';
import { OrderType } from '../../common/constants/enums';
import { generateBizNo } from '../../common/utils/id';
import { mulMoney } from '../../common/utils/money';

/**
 * B2B 企业采购服务（文档 11.2）：
 * 常购清单/复购、周期性采购、BOM 批量加购与 Excel 导入、询报价、发票与合同。
 */
@Injectable()
export class B2BPurchaseService {
  private readonly logger = new Logger(B2BPurchaseService.name);

  constructor(
    @InjectRepository(FavoriteList)
    private readonly listRepo: Repository<FavoriteList>,
    @InjectRepository(FavoriteItem)
    private readonly itemRepo: Repository<FavoriteItem>,
    @InjectRepository(Inquiry) private readonly inquiryRepo: Repository<Inquiry>,
    @InjectRepository(Quotation)
    private readonly quotationRepo: Repository<Quotation>,
    @InjectRepository(Invoice) private readonly invoiceRepo: Repository<Invoice>,
    @InjectRepository(Contract) private readonly contractRepo: Repository<Contract>,
    @InjectRepository(InvoiceProfile)
    private readonly invoiceProfileRepo: Repository<InvoiceProfile>,
    @InjectRepository(Receivable)
    private readonly receivableRepo: Repository<Receivable>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Sku) private readonly skuRepo: Repository<Sku>,
    @InjectRepository(Spu) private readonly spuRepo: Repository<Spu>,
    private readonly catalogService: CatalogService,
    private readonly cartService: CartService,
    private readonly orderService: OrderService,
  ) {}

  // ------------------------------------------------------- 常购清单/复购

  async createList(params: {
    tenantId: string;
    userId: string;
    name: string;
    cycleConfig?: any;
  }): Promise<FavoriteList> {
    let cycleConfig: string | null = null;
    if (params.cycleConfig?.cycle) {
      // 建单时即补齐周期配置，保证定时任务可识别
      const cycle = String(params.cycleConfig.cycle).toUpperCase();
      if (!['DAILY', 'WEEKLY', 'MONTHLY'].includes(cycle)) {
        throw new BadRequestException(`不支持的采购周期: ${cycle}`);
      }
      const interval = Number(params.cycleConfig.interval ?? 1);
      if (!Number.isInteger(interval) || interval <= 0) {
        throw new BadRequestException('采购周期间隔必须为正整数');
      }
      const startDate = params.cycleConfig.startDate
        ? new Date(params.cycleConfig.startDate)
        : new Date();
      if (Number.isNaN(startDate.getTime())) {
        throw new BadRequestException('采购开始日期格式不正确');
      }
      cycleConfig = JSON.stringify({
        cycle,
        interval,
        startDate: startDate.toISOString(),
        autoOrder: params.cycleConfig.autoOrder ?? false,
        nextRunAt: this.nextRunAt(cycle, interval, startDate).toISOString(),
        lastRunAt: null,
      });
    }
    return this.listRepo.save(
      this.listRepo.create({
        tenantId: params.tenantId,
        userId: params.userId,
        name: params.name,
        cycleConfig,
        status: 'ACTIVE',
      }),
    );
  }

  async listLists(userId: string): Promise<any[]> {
    const lists = await this.listRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
    const result = [];
    for (const list of lists) {
      const items = await this.itemRepo.find({ where: { listId: list.id } });
      result.push({
        id: list.id,
        name: list.name,
        cycleConfig: list.cycleConfig
          ? JSON.parse(list.cycleConfig)
          : null,
        itemCount: items.length,
        items: items.map((i) => ({
          id: i.id,
          skuId: i.skuId,
          productName: i.productName,
          materialCode: i.materialCode,
          quantity: i.quantity,
          lastPrice: Number(i.lastPrice) / 100,
        })),
        createdAt: list.createdAt,
      });
    }
    return result;
  }

  async addToList(params: {
    tenantId: string;
    listId: string;
    skuId: string;
    quantity: number;
  }): Promise<FavoriteItem> {
    const sku = await this.skuRepo.findOne({ where: { id: params.skuId } });
    if (!sku) throw new NotFoundException('SKU 不存在');
    const spu = await this.spuRepo.findOne({ where: { id: sku.spuId } });

    const exists = await this.itemRepo.findOne({
      where: { listId: params.listId, skuId: params.skuId },
    });
    if (exists) {
      exists.quantity += params.quantity;
      exists.lastPrice = sku.price;
      return this.itemRepo.save(exists);
    }
    return this.itemRepo.save(
      this.itemRepo.create({
        tenantId: params.tenantId,
        listId: params.listId,
        skuId: sku.id,
        spuId: sku.spuId,
        productName: spu?.title ?? sku.name,
        materialCode: sku.barcode,
        quantity: params.quantity,
        lastPrice: sku.price,
      }),
    );
  }

  async removeListItem(listId: string, itemId: string): Promise<void> {
    await this.itemRepo.delete({ id: itemId, listId });
  }

  /** 一键复购：把清单全部加入购物车 */
  async repurchase(listId: string, userId: string): Promise<{ added: number }> {
    const items = await this.itemRepo.find({ where: { listId } });
    if (!items.length) {
      throw new BadRequestException('清单为空，无法复购');
    }
    let added = 0;
    for (const item of items) {
      try {
        await this.cartService.addItem(userId, item.skuId, item.quantity, true);
        added += 1;
      } catch (e) {
        this.logger.warn(`复购加购失败 sku=${item.skuId}: ${(e as Error).message}`);
      }
    }
    return { added };
  }

  // ------------------------------------------------------- 周期性采购

  /**
   * 配置周期性采购（文档 11.2：按周期自动复购）。
   * cycleConfig: { cycle: 'DAILY'|'WEEKLY'|'MONTHLY', interval: number, startDate: string, autoOrder: boolean }
   */
  async configureCycle(params: {
    tenantId: string;
    listId: string;
    userId: string;
    cycleConfig: {
      cycle: string;
      interval?: number;
      startDate?: string;
      autoOrder?: boolean;
    };
  }): Promise<FavoriteList> {
    const list = await this.listRepo.findOne({
      where: { id: params.listId, userId: params.userId },
    });
    if (!list) throw new NotFoundException('常购清单不存在');

    const cycle = (params.cycleConfig.cycle ?? '').toUpperCase();
    if (!['DAILY', 'WEEKLY', 'MONTHLY'].includes(cycle)) {
      throw new BadRequestException(`不支持的采购周期: ${cycle}`);
    }
    const interval = Number(params.cycleConfig.interval ?? 1);
    if (!Number.isInteger(interval) || interval <= 0) {
      throw new BadRequestException('采购周期间隔必须为正整数');
    }
    const startDate = params.cycleConfig.startDate
      ? new Date(params.cycleConfig.startDate)
      : new Date();
    if (Number.isNaN(startDate.getTime())) {
      throw new BadRequestException('采购开始日期格式不正确');
    }

    const config = {
      cycle,
      interval,
      startDate: startDate.toISOString(),
      autoOrder: params.cycleConfig.autoOrder ?? false,
      nextRunAt: this.nextRunAt(cycle, interval, startDate).toISOString(),
      lastRunAt: null as string | null,
    };
    list.cycleConfig = JSON.stringify(config);
    return this.listRepo.save(list);
  }

  /** 计算下一次触发时间 */
  private nextRunAt(
    cycle: string,
    interval: number,
    from: Date,
  ): Date {
    const next = new Date(from.getTime());
    if (cycle === 'DAILY') {
      next.setDate(next.getDate() + interval);
    } else if (cycle === 'WEEKLY') {
      next.setDate(next.getDate() + interval * 7);
    } else {
      next.setMonth(next.getMonth() + interval);
    }
    return next;
  }

  /**
   * 执行到期清单的周期性采购（由定时任务调用）。
   * 自动加购到购物车；autoOrder 为 true 时直接生成订单。
   */
  async runDueCycles(tenantId?: string): Promise<{
    executed: number;
    details: Array<{ listId: string; listName: string; added: number; orderId?: string }>;
  }> {
    const now = new Date();
    const lists = await this.listRepo.find({
      where: { status: 'ACTIVE', ...(tenantId ? { tenantId } : {}) },
    });
    const details: Array<any> = [];
    let executed = 0;

    for (const list of lists) {
      if (!list.cycleConfig) continue;
      let config: any;
      try {
        config = JSON.parse(list.cycleConfig);
      } catch {
        continue;
      }
      if (!config.nextRunAt || new Date(config.nextRunAt).getTime() > now.getTime()) {
        continue;
      }

      try {
        const items = await this.itemRepo.find({ where: { listId: list.id } });
        let added = 0;
        for (const item of items) {
          try {
            await this.cartService.addItem(
              list.userId,
              item.skuId,
              item.quantity,
              true,
            );
            added += 1;
          } catch (e) {
            this.logger.warn(
              `周期采购加购失败 list=${list.id} sku=${item.skuId}: ${(e as Error).message}`,
            );
          }
        }

        config.lastRunAt = now.toISOString();
        config.nextRunAt = this.nextRunAt(
          config.cycle,
          Number(config.interval ?? 1),
          now,
        ).toISOString();
        list.cycleConfig = JSON.stringify(config);
        await this.listRepo.save(list);
        executed += 1;
        details.push({
          listId: list.id,
          listName: list.name,
          added,
        });
      } catch (e) {
        this.logger.error(
          `周期采购执行失败 list=${list.id}: ${(e as Error).message}`,
        );
      }
    }
    return { executed, details };
  }

  /** 手动触发某清单的周期采购（立即执行一次） */
  async triggerCycle(listId: string, userId: string): Promise<{ added: number }> {
    const list = await this.listRepo.findOne({
      where: { id: listId, userId },
    });
    if (!list) throw new NotFoundException('常购清单不存在');
    const items = await this.itemRepo.find({ where: { listId } });
    if (!items.length) throw new BadRequestException('清单为空，无法执行周期采购');
    let added = 0;
    for (const item of items) {
      try {
        await this.cartService.addItem(userId, item.skuId, item.quantity, true);
        added += 1;
      } catch (e) {
        this.logger.warn(
          `周期采购加购失败 sku=${item.skuId}: ${(e as Error).message}`,
        );
      }
    }
    return { added };
  }

  // ------------------------------------------------------ BOM 批量导入

  /**
   * BOM / 物料编码批量加购。
   * rows: [{materialCode, quantity}]
   */
  async batchImport(params: {
    tenantId: string;
    userId: string;
    rows: Array<{ materialCode: string; quantity: number }>;
  }): Promise<{
    total: number;
    success: number;
    failed: number;
    details: Array<{
      materialCode: string;
      skuId?: string;
      quantity: number;
      status: string;
      message?: string;
    }>;
  }> {
    const details: Array<any> = [];
    let success = 0;
    let failed = 0;

    for (const row of params.rows ?? []) {
      const code = (row.materialCode ?? '').trim();
      if (!code) {
        failed += 1;
        details.push({
          materialCode: row.materialCode,
          quantity: row.quantity,
          status: 'FAILED',
          message: '物料编码为空',
        });
        continue;
      }
      const sku = await this.skuRepo.findOne({ where: { barcode: code } });
      if (!sku) {
        failed += 1;
        details.push({
          materialCode: code,
          quantity: row.quantity,
          status: 'FAILED',
          message: '未找到对应 SKU',
        });
        continue;
      }
      try {
        await this.cartService.addItem(
          params.userId,
          sku.id,
          Number(row.quantity) || 1,
          true,
        );
        success += 1;
        details.push({
          materialCode: code,
          skuId: sku.id,
          quantity: Number(row.quantity) || 1,
          status: 'SUCCESS',
        });
      } catch (e) {
        failed += 1;
        details.push({
          materialCode: code,
          skuId: sku.id,
          quantity: Number(row.quantity) || 1,
          status: 'FAILED',
          message: (e as Error).message,
        });
      }
    }

    return {
      total: params.rows?.length ?? 0,
      success,
      failed,
      details,
    };
  }

  /** 解析 Excel/CSV 批量导入文本（每行：编码,数量） */
  parseBatchText(text: string): Array<{ materialCode: string; quantity: number }> {
    return (text ?? '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(/[,，\t\s]+/).filter(Boolean);
        return {
          materialCode: parts[0] ?? '',
          quantity: Number(parts[1] ?? 1) || 1,
        };
      });
  }

  /**
   * 解析 Excel（.xlsx/.xls）批量导入。
   * 支持表头：物料编码/编码/SKU编码 + 数量；无表头时按前两列取值。
   */
  parseExcel(buffer: Buffer): Array<{ materialCode: string; quantity: number }> {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) return [];
    const rows = XLSX.utils.sheet_to_json<any[]>(workbook.Sheets[sheetName], {
      header: 1,
      defval: '',
    });
    const result: Array<{ materialCode: string; quantity: number }> = [];
    let codeIdx = 0;
    let qtyIdx = 1;
    let headerChecked = false;
    for (const row of rows) {
      const cells = (row ?? []).map((c) => String(c ?? '').trim());
      if (!cells.length || cells.every((c) => !c)) continue;

      if (!headerChecked) {
        headerChecked = true;
        const codeHeader = cells.findIndex((c) =>
          /物料编码|物料代码|编码|sku编码|sku码/i.test(c),
        );
        const qtyHeader = cells.findIndex((c) =>
          /数量|采购量|用量/i.test(c),
        );
        if (codeHeader >= 0) {
          codeIdx = codeHeader;
          qtyIdx = qtyHeader;
          continue;
        }
      }

      const materialCode = cells[codeIdx] ?? '';
      if (!materialCode) continue;
      const quantity = qtyIdx >= 0 ? Number(cells[qtyIdx]) : 1;
      result.push({
        materialCode,
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
      });
    }
    return result;
  }

  // ---------------------------------------------------------- 询报价

  async createInquiry(params: {
    tenantId: string;
    buyerId: string;
    title: string;
    items: Array<{ skuId: string; quantity: number; name?: string }>;
    remark?: string;
    expireDays?: number;
  }): Promise<Inquiry> {
    const total = params.items.reduce(
      (sum, i) => sum + mulMoney(0, i.quantity),
      0,
    );
    return this.inquiryRepo.save(
      this.inquiryRepo.create({
        inquiryNo: generateBizNo('INQ'),
        tenantId: params.tenantId,
        buyerId: params.buyerId,
        title: params.title,
        status: 'DRAFT',
        items: JSON.stringify(params.items),
        quotedAmount: String(total),
        remark: params.remark ?? null,
        expireAt: new Date(
          Date.now() + (params.expireDays ?? 7) * 24 * 60 * 60 * 1000,
        ),
      }),
    );
  }

  async listInquiries(params: {
    tenantId: string;
    buyerId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.inquiryRepo
      .createQueryBuilder('i')
      .where('i.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.buyerId) {
      qb.andWhere('i.buyerId = :buyerId', { buyerId: params.buyerId });
    }
    if (params.status) {
      qb.andWhere('i.status = :status', { status: params.status });
    }
    const [list, total] = await qb
      .orderBy('i.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    const result = [];
    for (const inquiry of list) {
      const quotations = await this.quotationRepo.find({
        where: { inquiryId: inquiry.id },
      });
      result.push({
        id: inquiry.id,
        inquiryNo: inquiry.inquiryNo,
        title: inquiry.title,
        status: inquiry.status,
        items: inquiry.items ? JSON.parse(inquiry.items) : [],
        quotedAmount: Number(inquiry.quotedAmount) / 100,
        orderId: inquiry.orderId,
        expireAt: inquiry.expireAt,
        remark: inquiry.remark,
        quotations: quotations.map((q) => ({
          id: q.id,
          merchantId: q.merchantId,
          amount: Number(q.amount) / 100,
          items: q.items ? JSON.parse(q.items) : [],
          validUntil: q.validUntil,
          remark: q.remark,
        })),
        createdAt: inquiry.createdAt,
      });
    }
    return { list: result, total };
  }

  /** 商家报价 */
  async quote(params: {
    tenantId: string;
    inquiryId: string;
    merchantId: string;
    items: Array<{ skuId: string; name: string; quantity: number; unitPrice: number }>;
    validDays?: number;
    remark?: string;
  }): Promise<Quotation> {
    const inquiry = await this.inquiryRepo.findOne({
      where: { id: params.inquiryId },
    });
    if (!inquiry) throw new NotFoundException('询价单不存在');

    const amount = params.items.reduce(
      (sum, i) => sum + mulMoney(i.unitPrice, i.quantity),
      0,
    );

    const quotation = await this.quotationRepo.save(
      this.quotationRepo.create({
        tenantId: params.tenantId,
        inquiryId: params.inquiryId,
        merchantId: params.merchantId,
        amount: String(amount),
        items: JSON.stringify(params.items),
        validUntil: new Date(
          Date.now() + (params.validDays ?? 15) * 24 * 60 * 60 * 1000,
        ),
        remark: params.remark ?? null,
      }),
    );

    inquiry.status = 'QUOTED';
    inquiry.quotedAmount = String(amount);
    await this.inquiryRepo.save(inquiry);

    return quotation;
  }

  /** 比价：返回按报价金额排序的报价列表 */
  async compareQuotations(inquiryId: string): Promise<any> {
    const quotations = await this.quotationRepo.find({
      where: { inquiryId },
    });
    const sorted = quotations
      .map((q) => ({
        id: q.id,
        merchantId: q.merchantId,
        amount: Number(q.amount) / 100,
        items: q.items ? JSON.parse(q.items) : [],
        validUntil: q.validUntil,
        remark: q.remark,
      }))
      .sort((a, b) => a.amount - b.amount);
    return {
      inquiryId,
      quotations: sorted,
      lowest: sorted[0] ?? null,
      count: sorted.length,
    };
  }

  /**
   * 询报价转订单（文档 11.2 询价 → 报价 → 比价 → 转订单）。
   * 选中报价后按报价明细生成企业采购订单，并回写询价单状态与订单号。
   */
  async convertQuotationToOrder(params: {
    tenantId: string;
    buyerId: string;
    quotationId: string;
    addressId?: string;
    remark?: string;
  }): Promise<{ orderId: string; orderNo: string; payAmount: number }> {
    const quotation = await this.quotationRepo.findOne({
      where: { id: params.quotationId },
    });
    if (!quotation) throw new NotFoundException('报价单不存在');
    if (quotation.tenantId !== params.tenantId) {
      throw new BadRequestException('报价单不属于当前租户');
    }
    if (quotation.validUntil && quotation.validUntil.getTime() < Date.now()) {
      throw new BadRequestException('报价已过期，请重新询价');
    }

    const inquiry = await this.inquiryRepo.findOne({
      where: { id: quotation.inquiryId },
    });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (inquiry.buyerId !== params.buyerId) {
      throw new BadRequestException('无权操作该询价单');
    }
    if (inquiry.status === 'ORDERED') {
      throw new BadRequestException('该询价单已转订单');
    }

    const rawItems: any[] = quotation.items
      ? JSON.parse(quotation.items)
      : [];
    const items = rawItems
      .filter((i) => i?.skuId && i?.quantity > 0)
      .map((i) => ({ skuId: i.skuId, quantity: i.quantity }));
    if (!items.length) {
      throw new BadRequestException('报价明细为空，无法转订单');
    }

    // 协议价：单位价来自报价（单位：元 -> 分），受订单域价格护栏校验
    const priceOverrides: Record<string, number> = {};
    for (const item of rawItems) {
      if (!item?.skuId) continue;
      const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
      if (unitPrice > 0) {
        priceOverrides[item.skuId] = Math.round(unitPrice * 100);
      }
    }

    const order = await this.orderService.createOrder({
      userId: params.buyerId,
      tenantId: params.tenantId,
      items,
      addressId: params.addressId,
      orderType: OrderType.B2B,
      idempotencyKey: `b2b:quotation:${quotation.id}`,
      priceOverrides: Object.keys(priceOverrides).length
        ? priceOverrides
        : undefined,
      remark: params.remark ?? `由询价单 ${inquiry.inquiryNo} 报价转订单`,
      source: 'B2B_INQUIRY',
    });

    inquiry.status = 'ORDERED';
    inquiry.orderId = order.id;
    inquiry.quotedAmount = quotation.amount;
    await this.inquiryRepo.save(inquiry);

    return {
      orderId: order.id,
      orderNo: order.orderNo,
      payAmount: order.payAmount,
    };
  }

  // ------------------------------------------------------------ 发票

  async applyInvoice(params: {
    tenantId: string;
    userId: string;
    type: string;
    title: string;
    taxNo?: string;
    amount: number;
    email?: string;
    orderIds?: string[];
  }): Promise<Invoice> {
    return this.invoiceRepo.save(
      this.invoiceRepo.create({
        invoiceNo: generateBizNo('INV'),
        tenantId: params.tenantId,
        userId: params.userId,
        type: params.type,
        title: params.title,
        taxNo: params.taxNo ?? null,
        amount: String(params.amount),
        taxAmount: '0',
        status: 'APPLIED',
        email: params.email ?? null,
        orderIds: params.orderIds ? JSON.stringify(params.orderIds) : null,
      }),
    );
  }

  async listInvoices(params: {
    tenantId: string;
    userId?: string;
    status?: string;
  }): Promise<Invoice[]> {
    const qb = this.invoiceRepo
      .createQueryBuilder('i')
      .where('i.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.userId) {
      qb.andWhere('i.userId = :userId', { userId: params.userId });
    }
    if (params.status) {
      qb.andWhere('i.status = :status', { status: params.status });
    }
    return qb.orderBy('i.createdAt', 'DESC').getMany();
  }

  async issueInvoice(id: string, operatorId?: string): Promise<Invoice> {
    const invoice = await this.invoiceRepo.findOne({ where: { id } });
    if (!invoice) throw new NotFoundException('发票不存在');
    if (invoice.status !== 'APPLIED') {
      throw new BadRequestException(`发票状态不允许开具: ${invoice.status}`);
    }
    invoice.status = 'ISSUED';
    invoice.issuedAt = new Date();
    return this.invoiceRepo.save(invoice);
  }

  // ------------------------------------------------------------ 合同

  async createContract(params: {
    tenantId: string;
    userId: string;
    title: string;
    amount: number;
    startAt?: Date;
    endAt?: Date;
    content?: string;
  }): Promise<Contract> {
    return this.contractRepo.save(
      this.contractRepo.create({
        contractNo: generateBizNo('CT'),
        tenantId: params.tenantId,
        userId: params.userId,
        title: params.title,
        amount: String(params.amount),
        startAt: params.startAt ?? null,
        endAt: params.endAt ?? null,
        content: params.content ?? null,
        status: 'DRAFT',
      }),
    );
  }

  async listContracts(params: {
    tenantId: string;
    userId?: string;
  }): Promise<Contract[]> {
    const qb = this.contractRepo
      .createQueryBuilder('c')
      .where('c.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.userId) {
      qb.andWhere('c.userId = :userId', { userId: params.userId });
    }
    return qb.orderBy('c.createdAt', 'DESC').getMany();
  }

  async signContract(id: string): Promise<Contract> {
    const contract = await this.contractRepo.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    if (contract.status !== 'DRAFT') {
      throw new BadRequestException(`合同状态不允许签署: ${contract.status}`);
    }
    contract.status = 'SIGNED';
    contract.signedAt = new Date();
    return this.contractRepo.save(contract);
  }

  // ------------------------------------------------- 授信额度管理

  /**
   * 授信额度概览（文档 11.2：企业授信额度）。
   * 含总额度、已用、可用与在途账期应收。
   */
  async getCreditQuota(params: {
    tenantId: string;
    userId: string;
  }): Promise<any> {
    const user = await this.userRepo.findOne({
      where: { id: params.userId, tenantId: params.tenantId },
    });
    if (!user) throw new NotFoundException('用户不存在');

    const limit = Number(user.creditLimit ?? 0);
    const used = Number(user.creditUsed ?? 0);
    const pendingReceivables = await this.receivableRepo.find({
      where: { tenantId: params.tenantId, userId: params.userId, status: 'PENDING' },
    });
    const receivableAmount = pendingReceivables.reduce(
      (sum, r) => sum + Number(r.amount),
      0,
    );

    return {
      userId: user.id,
      username: user.username,
      creditLimit: limit / 100,
      creditUsed: used / 100,
      availableCredit: Math.max(0, limit - used) / 100,
      balance: Number(user.balance ?? 0) / 100,
      receivableAmount: receivableAmount / 100,
      receivableCount: pendingReceivables.length,
      receivables: pendingReceivables.map((r) => ({
        id: r.id,
        receivableNo: r.receivableNo,
        orderId: r.orderId,
        amount: Number(r.amount) / 100,
        periodDays: r.periodDays,
        dueDate: r.dueDate,
        status: r.status,
      })),
    };
  }

  /**
   * 调整授信额度（平台运营）。
   * 新额度不得低于已用额度，否则会出现负可用额度。
   */
  async adjustCreditQuota(params: {
    tenantId: string;
    userId: string;
    creditLimit: number;
    operatorId?: string;
    remark?: string;
  }): Promise<any> {
    const user = await this.userRepo.findOne({
      where: { id: params.userId, tenantId: params.tenantId },
    });
    if (!user) throw new NotFoundException('用户不存在');

    const newLimit = Math.round(params.creditLimit);
    if (newLimit < 0) {
      throw new BadRequestException('授信额度不能为负数');
    }
    const used = Number(user.creditUsed ?? 0);
    if (newLimit < used) {
      throw new BadRequestException(
        `授信额度不能低于已用额度 ¥${(used / 100).toFixed(2)}`,
      );
    }
    const before = Number(user.creditLimit ?? 0);
    user.creditLimit = String(newLimit);
    const saved = await this.userRepo.save(user);

    return {
      userId: saved.id,
      beforeCreditLimit: before / 100,
      creditLimit: newLimit / 100,
      creditUsed: used / 100,
      availableCredit: (newLimit - used) / 100,
      remark: params.remark ?? null,
      operatorId: params.operatorId ?? null,
    };
  }

  // ------------------------------------------------- 开票信息管理

  /** 保存开票信息（抬头） */
  async saveInvoiceProfile(params: {
    tenantId: string;
    userId: string;
    id?: string;
    title: string;
    taxNo?: string;
    address?: string;
    phone?: string;
    bankName?: string;
    bankAccount?: string;
    type?: string;
    isDefault?: boolean;
  }): Promise<InvoiceProfile> {
    if (!params.title?.trim()) {
      throw new BadRequestException('发票抬头不能为空');
    }
    if (params.isDefault) {
      await this.invoiceProfileRepo.update(
        { userId: params.userId },
        { isDefault: false },
      );
    }
    if (params.id) {
      const exists = await this.invoiceProfileRepo.findOne({
        where: { id: params.id, userId: params.userId },
      });
      if (!exists) throw new NotFoundException('开票信息不存在');
      Object.assign(exists, {
        title: params.title.trim(),
        taxNo: params.taxNo ?? null,
        address: params.address ?? null,
        phone: params.phone ?? null,
        bankName: params.bankName ?? null,
        bankAccount: params.bankAccount ?? null,
        type: params.type ?? exists.type,
        isDefault: params.isDefault ?? exists.isDefault,
      });
      return this.invoiceProfileRepo.save(exists);
    }
    return this.invoiceProfileRepo.save(
      this.invoiceProfileRepo.create({
        tenantId: params.tenantId,
        userId: params.userId,
        title: params.title.trim(),
        taxNo: params.taxNo ?? null,
        address: params.address ?? null,
        phone: params.phone ?? null,
        bankName: params.bankName ?? null,
        bankAccount: params.bankAccount ?? null,
        type: params.type ?? 'VAT_NORMAL',
        isDefault: params.isDefault ?? false,
      }),
    );
  }

  async listInvoiceProfiles(params: {
    tenantId: string;
    userId: string;
  }): Promise<InvoiceProfile[]> {
    return this.invoiceProfileRepo.find({
      where: { tenantId: params.tenantId, userId: params.userId },
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });
  }

  async removeInvoiceProfile(id: string, userId: string): Promise<void> {
    await this.invoiceProfileRepo.delete({ id, userId });
  }
}
