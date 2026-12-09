import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Like, MoreThanOrEqual, LessThanOrEqual } from 'typeorm';
import { Spu } from '../../database/entities/catalog.spu.entity';
import { Sku } from '../../database/entities/catalog.sku.entity';
import { Category } from '../../database/entities/catalog.category.entity';
import { Brand } from '../../database/entities/catalog.brand.entity';
import { Tenant } from '../../database/entities/user.tenant.entity';
import { CacheStore } from '../../common/modules/cache/cache.interface';
import { EventBus } from '../../common/modules/mq/event-bus';
import { yuanToCents } from '../../common/utils/money';

export interface SpuQuery {
  tenantId: string;
  keyword?: string;
  categoryId?: string;
  brandId?: string;
  merchantId?: string;
  minPrice?: number;
  maxPrice?: number;
  status?: string;
  page?: number;
  pageSize?: number;
  sortBy?: 'sales' | 'price_asc' | 'price_desc' | 'newest';
}

export interface SpuWithSkus extends Record<string, any> {
  skus: any[];
}

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);
  /** 商品详情缓存 TTL（秒） */
  private readonly detailTtl = 300;

  constructor(
    @InjectRepository(Spu) private readonly spuRepo: Repository<Spu>,
    @InjectRepository(Sku) private readonly skuRepo: Repository<Sku>,
    @InjectRepository(Category) private readonly categoryRepo: Repository<Category>,
    @InjectRepository(Brand) private readonly brandRepo: Repository<Brand>,
    @InjectRepository(Tenant) private readonly tenantRepo: Repository<Tenant>,
    private readonly cache: CacheStore,
    private readonly eventBus: EventBus,
  ) {}

  /** 解析默认租户（用于未登录的公开接口） */
  async resolveDefaultTenantId(): Promise<string> {
    const cached = await this.cache.get('catalog:default-tenant');
    if (cached) return cached;
    const tenant = await this.tenantRepo.findOne({ where: { status: 'ACTIVE' } });
    const tenantId = tenant?.id ?? 'default';
    await this.cache.set('catalog:default-tenant', tenantId, 60);
    return tenantId;
  }

  // ------------------------------------------------------------ 类目/品牌

  async listCategories(tenantId: string): Promise<Category[]> {
    const key = `catalog:categories:${tenantId}`;
    const cached = await this.cache.get(key);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        /* 缓存损坏则回源 */
      }
    }
    const list = await this.categoryRepo.find({
      where: { tenantId },
      order: { level: 'ASC', sort: 'ASC' },
    });
    await this.cache.set(key, JSON.stringify(list), 600);
    return list;
  }

  async createCategory(dto: {
    tenantId: string;
    name: string;
    parentId?: string;
    code?: string;
    attributeTemplate?: any;
  }): Promise<Category> {
    let level = 1;
    if (dto.parentId) {
      const parent = await this.categoryRepo.findOne({
        where: { id: dto.parentId },
      });
      if (!parent) throw new NotFoundException('上级类目不存在');
      level = parent.level + 1;
    }
    const category = await this.categoryRepo.save(
      this.categoryRepo.create({
        tenantId: dto.tenantId,
        name: dto.name,
        parentId: dto.parentId ?? null,
        code: dto.code ?? null,
        level,
        attributeTemplate: dto.attributeTemplate
          ? JSON.stringify(dto.attributeTemplate)
          : null,
        status: 'ACTIVE',
      }),
    );
    await this.invalidateCategoryCache(dto.tenantId);
    return category;
  }

  async updateCategory(
    id: string,
    dto: Partial<{ name: string; sort: number; status: string; attributeTemplate: any }>,
  ): Promise<Category> {
    const category = await this.categoryRepo.findOne({ where: { id } });
    if (!category) throw new NotFoundException('类目不存在');
    if (dto.name !== undefined) category.name = dto.name;
    if (dto.sort !== undefined) category.sort = dto.sort;
    if (dto.status !== undefined) category.status = dto.status;
    if (dto.attributeTemplate !== undefined) {
      category.attributeTemplate = JSON.stringify(dto.attributeTemplate);
    }
    const saved = await this.categoryRepo.save(category);
    await this.invalidateCategoryCache(saved.tenantId);
    return saved;
  }

  private async invalidateCategoryCache(tenantId: string): Promise<void> {
    await this.cache.del(`catalog:categories:${tenantId}`);
  }

  async listBrands(tenantId: string): Promise<Brand[]> {
    return this.brandRepo.find({
      where: { tenantId },
      order: { sort: 'ASC' },
    });
  }

  async createBrand(dto: {
    tenantId: string;
    name: string;
    logo?: string;
  }): Promise<Brand> {
    return this.brandRepo.save(
      this.brandRepo.create({
        tenantId: dto.tenantId,
        name: dto.name,
        logo: dto.logo ?? null,
        status: 'ACTIVE',
      }),
    );
  }

  // ---------------------------------------------------------------- SPU

  async createSpu(
    tenantId: string,
    dto: {
      title: string;
      subTitle?: string;
      categoryId?: string;
      brandId?: string;
      merchantId?: string;
      description?: string;
      images?: string[];
      marketPrice?: number;
      specDefinition?: any;
      attributes?: any;
      skus: Array<{
        name: string;
        specs?: Record<string, string>;
        price: number;
        costPrice?: number;
        marketPrice?: number;
        barcode?: string;
        stock?: number;
        weight?: number;
      }>;
    },
  ): Promise<SpuWithSkus> {
    if (!dto.skus?.length) {
      throw new BadRequestException('至少需要一个 SKU');
    }
    const minPrice = Math.min(...dto.skus.map((s) => yuanToCents(s.price)));

    const spu = await this.spuRepo.save(
      this.spuRepo.create({
        tenantId,
        title: dto.title,
        subTitle: dto.subTitle ?? null,
        categoryId: dto.categoryId ?? null,
        brandId: dto.brandId ?? null,
        merchantId: dto.merchantId ?? null,
        description: dto.description ?? null,
        images: dto.images ? JSON.stringify(dto.images) : null,
        specDefinition: dto.specDefinition
          ? JSON.stringify(dto.specDefinition)
          : null,
        attributes: dto.attributes ? JSON.stringify(dto.attributes) : null,
        marketPrice: String(yuanToCents(dto.marketPrice ?? 0)),
        minPrice: String(minPrice),
        status: 'DRAFT',
        auditStatus: 'PENDING',
      }),
    );

    const skus = await this.skuRepo.save(
      dto.skus.map((s) =>
        this.skuRepo.create({
          tenantId,
          spuId: spu.id,
          name: s.name,
          specs: s.specs ? JSON.stringify(s.specs) : null,
          price: String(yuanToCents(s.price)),
          costPrice: String(yuanToCents(s.costPrice ?? 0)),
          marketPrice: String(yuanToCents(s.marketPrice ?? dto.marketPrice ?? 0)),
          barcode: s.barcode ?? null,
          stock: s.stock ?? 0,
          weight: s.weight ?? 0,
          status: 'ACTIVE',
        }),
      ),
    );

    await this.eventBus.publish({
      type: 'catalog.spu.created',
      topic: 'ecommerce.catalog.events',
      aggregateId: spu.id,
      payload: { spuId: spu.id, tenantId, skuCount: skus.length },
    });

    return { ...spu, skus };
  }

  async updateSpu(
    id: string,
    dto: Partial<{
      title: string;
      subTitle: string;
      categoryId: string;
      brandId: string;
      description: string;
      images: string[];
      marketPrice: number;
      status: string;
      auditStatus: string;
    }>,
  ): Promise<Spu> {
    const spu = await this.spuRepo.findOne({ where: { id } });
    if (!spu) throw new NotFoundException('商品不存在');
    if (dto.title !== undefined) spu.title = dto.title;
    if (dto.subTitle !== undefined) spu.subTitle = dto.subTitle;
    if (dto.categoryId !== undefined) spu.categoryId = dto.categoryId;
    if (dto.brandId !== undefined) spu.brandId = dto.brandId;
    if (dto.description !== undefined) spu.description = dto.description;
    if (dto.images !== undefined) spu.images = JSON.stringify(dto.images);
    if (dto.marketPrice !== undefined) {
      spu.marketPrice = String(yuanToCents(dto.marketPrice));
    }
    if (dto.status !== undefined) {
      spu.status = dto.status;
      if (dto.status === 'ON_SALE' && !spu.publishedAt) {
        spu.publishedAt = new Date();
      }
    }
    if (dto.auditStatus !== undefined) spu.auditStatus = dto.auditStatus;
    const saved = await this.spuRepo.save(spu);
    await this.invalidateDetail(id);
    await this.invalidateSpuCache(tenantOf(saved));
    return saved;
  }

  // ------------------------------------------------------------ 商品审核

  /**
   * 商品审核（文档 11.3：商家上架需平台审核）。
   * 审核通过才允许上架；拒绝时自动下架，避免违规商品在售。
   */
  async auditSpu(
    id: string,
    auditorId: string,
    approved: boolean,
    remark?: string,
    auditStatus?: string,
  ): Promise<Spu> {
    const spu = await this.spuRepo.findOne({ where: { id } });
    if (!spu) throw new NotFoundException('商品不存在');
    if (spu.auditStatus === 'APPROVED' && approved) {
      throw new BadRequestException('商品已通过审核，无需重复审核');
    }

    const before = {
      auditStatus: spu.auditStatus,
      status: spu.status,
    };
    if (auditStatus) {
      spu.auditStatus = auditStatus;
    } else {
      spu.auditStatus = approved ? 'APPROVED' : 'REJECTED';
    }
    if (!approved && spu.status === 'ON_SALE') {
      spu.status = 'OFF_SALE';
    }

    const saved = await this.spuRepo.save(spu);
    await this.invalidateDetail(id);
    await this.invalidateSpuCache(saved.tenantId);

    await this.eventBus.publish({
      type: 'catalog.spu.status.changed',
      topic: 'ecommerce.catalog.events',
      aggregateId: spu.id,
      payload: {
        spuId: spu.id,
        tenantId: spu.tenantId,
        auditStatus: saved.auditStatus,
        status: saved.status,
        auditorId,
        remark: remark ?? null,
        before,
      },
    });

    return saved;
  }

  /** 待审核商品列表（平台审核台） */
  async listPendingAudit(params: {
    tenantId: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.spuRepo
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: params.tenantId })
      .andWhere("s.auditStatus = 'PENDING'");
    const [list, total] = await qb
      .orderBy('s.createdAt', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((s) => ({
        id: s.id,
        title: s.title,
        merchantId: s.merchantId,
        categoryId: s.categoryId,
        minPrice: Number(s.minPrice) / 100,
        auditStatus: s.auditStatus,
        status: s.status,
        createdAt: s.createdAt,
      })),
      total,
    };
  }

  private async invalidateSpuCache(tenantId: string): Promise<void> {
    if (!tenantId) return;
    const keys = await this.cache.keys(`catalog:list:${tenantId}:*`);
    for (const key of keys) await this.cache.del(key);
  }

  async updateSku(
    id: string,
    dto: Partial<{
      name: string;
      price: number;
      costPrice: number;
      marketPrice: number;
      stock: number;
      barcode: string;
      status: string;
    }>,
  ): Promise<Sku> {
    const sku = await this.skuRepo.findOne({ where: { id } });
    if (!sku) throw new NotFoundException('SKU 不存在');
    if (dto.name !== undefined) sku.name = dto.name;
    if (dto.price !== undefined) sku.price = String(yuanToCents(dto.price));
    if (dto.costPrice !== undefined) {
      sku.costPrice = String(yuanToCents(dto.costPrice));
    }
    if (dto.marketPrice !== undefined) {
      sku.marketPrice = String(yuanToCents(dto.marketPrice));
    }
    if (dto.barcode !== undefined) sku.barcode = dto.barcode;
    if (dto.status !== undefined) sku.status = dto.status;
    const saved = await this.skuRepo.save(sku);

    // 同步 SPU 最低价
    const all = await this.skuRepo.find({ where: { spuId: sku.spuId } });
    const min = Math.min(...all.map((s) => Number(s.price)));
    await this.spuRepo.update({ id: sku.spuId }, { minPrice: String(min) });

    await this.invalidateDetail(sku.spuId);
    await this.invalidateSpuCache(sku.tenantId);
    return saved;
  }

  /** 上下架 */
  async changeStatus(id: string, status: string): Promise<Spu> {
    if (!['DRAFT', 'ON_SALE', 'OFF_SALE'].includes(status)) {
      throw new BadRequestException(`非法的商品状态: ${status}`);
    }
    const spu = await this.spuRepo.findOne({ where: { id } });
    if (!spu) throw new NotFoundException('商品不存在');
    spu.status = status;
    if (status === 'ON_SALE') {
      spu.publishedAt = spu.publishedAt ?? new Date();
    }
    const saved = await this.spuRepo.save(spu);
    await this.invalidateDetail(id);
    await this.invalidateSpuCache(saved.tenantId);
    await this.eventBus.publish({
      type: 'catalog.spu.status.changed',
      topic: 'ecommerce.catalog.events',
      aggregateId: saved.id,
      payload: { spuId: saved.id, status },
    });
    return saved;
  }

  // ------------------------------------------------------------ 商品列表

  async listSpus(query: SpuQuery): Promise<{ list: any[]; total: number }> {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 100);
    const qb = this.spuRepo
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: query.tenantId });

    if (query.status) {
      qb.andWhere('s.status = :status', { status: query.status });
    } else {
      qb.andWhere('s.status != :draft', { draft: 'DRAFT' });
    }
    if (query.keyword) {
      qb.andWhere('(s.title LIKE :kw OR s.subTitle LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.categoryId) {
      qb.andWhere('s.categoryId = :categoryId', {
        categoryId: query.categoryId,
      });
    }
    if (query.brandId) {
      qb.andWhere('s.brandId = :brandId', { brandId: query.brandId });
    }
    if (query.merchantId) {
      qb.andWhere('s.merchantId = :merchantId', {
        merchantId: query.merchantId,
      });
    }
    if (query.minPrice !== undefined) {
      qb.andWhere('CAST(s.minPrice AS INTEGER) >= :minPrice', {
        minPrice: query.minPrice,
      });
    }
    if (query.maxPrice !== undefined) {
      qb.andWhere('CAST(s.minPrice AS INTEGER) <= :maxPrice', {
        maxPrice: query.maxPrice,
      });
    }

    switch (query.sortBy) {
      case 'sales':
        qb.orderBy('s.sales', 'DESC');
        break;
      case 'price_asc':
        qb.orderBy('CAST(s.minPrice AS INTEGER)', 'ASC');
        break;
      case 'price_desc':
        qb.orderBy('CAST(s.minPrice AS INTEGER)', 'DESC');
        break;
      case 'newest':
        qb.orderBy('s.publishedAt', 'DESC');
        break;
      default:
        qb.orderBy('s.publishedAt', 'DESC');
    }

    const [list, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    // 附加载 SKU 摘要，便于前端直接加购
    const skuMap = await this.loadSkuSummaries(list.map((s) => s.id));

    return {
      list: list.map((s) =>
        this.toSpuDto(s, skuMap.get(s.id) ?? []),
      ),
      total,
    };
  }

  /** 批量加载 SKU 摘要，便于前端直接加购 */
  private async loadSkuSummaries(
    spuIds: string[],
  ): Promise<Map<string, any[]>> {
    const map = new Map<string, any[]>();
    if (!spuIds.length) return map;
    const skus = await this.skuRepo.find({ where: { spuId: In(spuIds) } });
    for (const sku of skus) {
      const arr = map.get(sku.spuId) ?? [];
      arr.push({
        id: sku.id,
        name: sku.name,
        specs: sku.specs ? JSON.parse(sku.specs) : {},
        price: Number(sku.price) / 100,
        marketPrice: Number(sku.marketPrice) / 100,
        stock: sku.stock,
        barcode: sku.barcode,
        image: sku.image,
        status: sku.status,
      });
      map.set(sku.spuId, arr);
    }
    return map;
  }

  private toSpuDto(spu: Spu, skus: any[] = []) {
    return {
      id: spu.id,
      title: spu.title,
      subTitle: spu.subTitle,
      categoryId: spu.categoryId,
      brandId: spu.brandId,
      merchantId: spu.merchantId,
      minPrice: Number(spu.minPrice) / 100,
      marketPrice: Number(spu.marketPrice) / 100,
      sales: spu.sales,
      status: spu.status,
      auditStatus: spu.auditStatus,
      images: spu.images ? JSON.parse(spu.images) : [],
      skus,
      publishedAt: spu.publishedAt,
      createdAt: spu.createdAt,
    };
  }

  // ------------------------------------------------------------ 商品详情

  /** 缓存治理指标（文档 3.4）：命中/穿透/击穿/回源 */
  private readonly cacheStats = {
    hit: 0,
    miss: 0,
    nullGuard: 0,
    lockWait: 0,
    rebuild: 0,
  };

  getDetailCacheStats(): Record<string, number> {
    return { ...this.cacheStats };
  }

  async getSpuDetail(id: string, tenantId?: string): Promise<any> {
    const key = `catalog:detail:${id}`;
    const nullKey = `catalog:detail:null:${id}`;
    const lockKey = `catalog:detail:lock:${id}`;

    // 空值占位：短时间内不重复回源查询不存在的商品（缓存穿透）
    if (await this.cache.exists(nullKey)) {
      this.cacheStats.nullGuard += 1;
      throw new NotFoundException('商品不存在');
    }

    const hit = await this.readDetailCache(key, tenantId);
    if (hit) {
      this.cacheStats.hit += 1;
      const freshSkus = await this.skuRepo.find({ where: { spuId: id } });
      return this.overlayRealtime(hit, freshSkus);
    }
    this.cacheStats.miss += 1;

    // 互斥重建：同一商品仅允许一个请求回源（缓存击穿）
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const token = await this.cache.lock(lockKey, 3000);
      if (!token) {
        this.cacheStats.lockWait += 1;
        await this.sleep(50);
        const waited = await this.readDetailCache(key, tenantId);
        if (waited) {
          const freshSkus = await this.skuRepo.find({ where: { spuId: id } });
          return this.overlayRealtime(waited, freshSkus);
        }
        if (await this.cache.exists(nullKey)) {
          this.cacheStats.nullGuard += 1;
          throw new NotFoundException('商品不存在');
        }
        continue;
      }

      try {
        this.cacheStats.rebuild += 1;
        const detail = await this.loadDetail(id, tenantId);
        // 价格与库存不进长缓存，缓存中置零，读取时实时覆盖
        await this.cache.set(
          key,
          JSON.stringify(this.stripRealtime(detail)),
          this.detailTtlWithJitter(),
        );
        return detail;
      } catch (error) {
        if (error instanceof NotFoundException) {
          await this.cache.set(nullKey, '1', 30);
        }
        throw error;
      } finally {
        await this.cache.unlock(lockKey, token);
      }
    }
    throw new NotFoundException('商品不存在');
  }

  private async readDetailCache(
    key: string,
    tenantId?: string,
  ): Promise<any | null> {
    const cached = await this.cache.get(key);
    if (!cached) return null;
    try {
      const parsed = JSON.parse(cached);
      if (tenantId && parsed.tenantId !== tenantId) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  private async loadDetail(id: string, tenantId?: string): Promise<any> {
    const spu = await this.spuRepo.findOne({ where: { id } });
    if (!spu) throw new NotFoundException('商品不存在');
    if (tenantId && spu.tenantId !== tenantId) {
      throw new NotFoundException('商品不存在');
    }

    const skus = await this.skuRepo.find({ where: { spuId: id } });
    const category = spu.categoryId
      ? await this.categoryRepo.findOne({ where: { id: spu.categoryId } })
      : null;
    const brand = spu.brandId
      ? await this.brandRepo.findOne({ where: { id: spu.brandId } })
      : null;

    const detail = {
      id: spu.id,
      tenantId: spu.tenantId,
      title: spu.title,
      subTitle: spu.subTitle,
      description: spu.description,
      categoryId: spu.categoryId,
      categoryName: category?.name ?? null,
      brandId: spu.brandId,
      brandName: brand?.name ?? null,
      merchantId: spu.merchantId,
      specDefinition: spu.specDefinition
        ? JSON.parse(spu.specDefinition)
        : [],
      attributes: spu.attributes ? JSON.parse(spu.attributes) : {},
      images: spu.images ? JSON.parse(spu.images) : [],
      minPrice: Number(spu.minPrice) / 100,
      marketPrice: Number(spu.marketPrice) / 100,
      sales: spu.sales,
      reviewCount: spu.reviewCount,
      status: spu.status,
      auditStatus: spu.auditStatus,
      publishedAt: spu.publishedAt,
      skus: skus.map((s) => ({
        id: s.id,
        name: s.name,
        specs: s.specs ? JSON.parse(s.specs) : {},
        price: Number(s.price) / 100,
        marketPrice: Number(s.marketPrice) / 100,
        stock: s.stock,
        barcode: s.barcode,
        image: s.image,
        status: s.status,
      })),
    };
    return detail;
  }

  /**
   * 缓存条目去掉实时字段；命中缓存时再从 SKU 实时表覆盖。
   * 这样标题/图片等可长缓存，价格与库存始终来自数据库。
   */
  private stripRealtime(detail: any): any {
    return {
      ...detail,
      minPrice: 0,
      marketPrice: 0,
      skus: (detail.skus ?? []).map((s: any) => ({
        ...s,
        price: 0,
        marketPrice: 0,
        stock: 0,
      })),
    };
  }

  private overlayRealtime(detail: any, skus: any[]): any {
    const byId = new Map(skus.map((s) => [s.id, s]));
    const active = skus.filter((s) => s.status === 'ACTIVE');
    const toYuan = (v: any): number => Number(v ?? 0) / 100;
    return {
      ...detail,
      minPrice: active.length
        ? Math.min(...active.map((s) => toYuan(s.price)))
        : 0,
      marketPrice: active.length
        ? Math.min(...active.map((s) => toYuan(s.marketPrice)))
        : 0,
      skus: (detail.skus ?? []).map((s: any) => {
        const fresh: any = byId.get(s.id);
        return {
          ...s,
          price: fresh ? toYuan(fresh.price) : s.price,
          marketPrice: fresh ? toYuan(fresh.marketPrice) : s.marketPrice,
          stock: fresh ? Number(fresh.stock ?? 0) : s.stock,
          status: fresh ? fresh.status : s.status,
        };
      }),
    };
  }

  /** TTL 随机抖动（±10%），避免批量过期造成雪崩 */
  private detailTtlWithJitter(): number {
    const jitter = Math.floor(Math.random() * (this.detailTtl * 0.2 + 1));
    return this.detailTtl - Math.floor(this.detailTtl * 0.1) + jitter;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async invalidateDetail(spuId: string): Promise<void> {
    await this.cache.del(`catalog:detail:${spuId}`);
    await this.cache.del(`catalog:detail:null:${spuId}`);
  }

  async getSku(skuId: string): Promise<Sku | null> {
    return this.skuRepo.findOne({ where: { id: skuId } });
  }

  async getSkuList(skuIds: string[]): Promise<Sku[]> {
    if (!skuIds.length) return [];
    return this.skuRepo.find({ where: { id: In(skuIds) } });
  }

  async getSpuList(spuIds: string[]): Promise<Spu[]> {
    if (!spuIds.length) return [];
    return this.spuRepo.find({ where: { id: In(spuIds) } });
  }

  async incrementSales(skuId: string, qty: number): Promise<void> {
    const sku = await this.skuRepo.findOne({ where: { id: skuId } });
    if (!sku) return;
    sku.stock = Math.max(0, sku.stock - qty);
    await this.skuRepo.save(sku);
    await this.spuRepo.increment({ id: sku.spuId }, 'sales', qty);
  }

  /** 类目下的全部子类目 id（用于类目筛选） */
  async getCategoryAndChildren(categoryId: string): Promise<string[]> {
    const all = await this.categoryRepo.find();
    const ids = [categoryId];
    let frontier = [categoryId];
    while (frontier.length) {
      const next: string[] = [];
      for (const cid of frontier) {
        for (const c of all) {
          if (c.parentId === cid && !ids.includes(c.id)) {
            ids.push(c.id);
            next.push(c.id);
          }
        }
      }
      frontier = next;
    }
    return ids;
  }
}

function tenantOf(spu: Spu): string {
  return spu.tenantId;
}
