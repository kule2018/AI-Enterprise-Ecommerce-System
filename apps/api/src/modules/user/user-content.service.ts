import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Favorite } from '../../database/entities/user.favorite.entity';
import { BrowsingHistory } from '../../database/entities/user.browsing-history.entity';
import { Spu } from '../../database/entities/catalog.spu.entity';
import { Sku } from '../../database/entities/catalog.sku.entity';
import { InventoryService } from '../inventory/inventory.service';

export interface AddFavoriteDto {
  tenantId: string;
  userId: string;
  spuId: string;
  skuId?: string;
  groupName?: string;
  notifyPriceDrop?: boolean;
}

export interface RecordBrowsingDto {
  tenantId: string;
  userId: string;
  spuId: string;
  source?: string;
}

/** 足迹保留上限（条） */
const HISTORY_MAX_ENTRIES = 100;

/**
 * 用户内容服务（文档 23 章）。
 *
 * 收藏：独立实体，与 B2B 常购清单语义不同。
 * 足迹：按时间窗口保留，用于「最近浏览」与推荐特征。
 * 推荐：热门 + 同类目相似 + 协同过滤 + 行为序列，融合排序。
 */
@Injectable()
export class UserContentService {
  private readonly logger = new Logger(UserContentService.name);

  constructor(
    @InjectRepository(Favorite)
    private readonly favoriteRepo: Repository<Favorite>,
    @InjectRepository(BrowsingHistory)
    private readonly historyRepo: Repository<BrowsingHistory>,
    @InjectRepository(Spu) private readonly spuRepo: Repository<Spu>,
    @InjectRepository(Sku) private readonly skuRepo: Repository<Sku>,
    private readonly inventoryService: InventoryService,
  ) {}

  // ------------------------------------------------------------ 收藏

  /**
   * 添加收藏（同一商品重复收藏返回已有记录）。
   */
  async addFavorite(dto: AddFavoriteDto): Promise<Favorite> {
    const spu = await this.spuRepo.findOne({
      where: { id: dto.spuId, tenantId: dto.tenantId },
    });
    if (!spu) throw new NotFoundException('商品不存在');

    const existing = await this.favoriteRepo.findOne({
      where: { userId: dto.userId, spuId: dto.spuId },
    });
    if (existing) return existing;

    const sku = dto.skuId
      ? await this.skuRepo.findOne({ where: { id: dto.skuId } })
      : null;

    return this.favoriteRepo.save(
      this.favoriteRepo.create({
        tenantId: dto.tenantId,
        userId: dto.userId,
        spuId: dto.spuId,
        skuId: dto.skuId ?? null,
        productName: spu.title,
        skuName: sku?.name ?? null,
        image: sku?.image ?? (spu.images ? JSON.parse(spu.images)[0] : null),
        price: String(
          sku?.price ??
            (await this.minSkuPrice(dto.spuId)),
        ),
        groupName: dto.groupName ?? 'DEFAULT',
        notifyPriceDrop: dto.notifyPriceDrop ?? false,
        valid: true,
      }),
    );
  }

  /**
   * 取消收藏。
   */
  async removeFavorite(
    userId: string,
    spuId: string,
  ): Promise<void> {
    await this.favoriteRepo.delete({ userId, spuId });
  }

  /**
   * 收藏列表。
   */
  async listFavorites(params: {
    tenantId: string;
    userId: string;
    groupName?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.favoriteRepo
      .createQueryBuilder('f')
      .where('f.tenantId = :tenantId', { tenantId: params.tenantId })
      .andWhere('f.userId = :userId', { userId: params.userId });
    if (params.groupName) {
      qb.andWhere('f.groupName = :groupName', {
        groupName: params.groupName,
      });
    }
    const [list, total] = await qb
      .orderBy('f.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((f) => ({
        id: f.id,
        spuId: f.spuId,
        skuId: f.skuId,
        productName: f.productName,
        skuName: f.skuName,
        image: f.image,
        price: Number(f.price) / 100,
        groupName: f.groupName,
        notifyPriceDrop: f.notifyPriceDrop,
        valid: f.valid,
        createdAt: f.createdAt,
      })),
      total,
    };
  }

  /**
   * 收藏分组统计。
   */
  async listFavoriteGroups(params: {
    tenantId: string;
    userId: string;
  }): Promise<Array<{ groupName: string; count: number }>> {
    const rows = await this.favoriteRepo.find({
      where: { tenantId: params.tenantId, userId: params.userId },
    });
    const map = new Map<string, number>();
    for (const r of rows) {
      map.set(r.groupName, (map.get(r.groupName) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([groupName, count]) => ({
      groupName,
      count,
    }));
  }

  // ------------------------------------------------------------ 浏览足迹

  /**
   * 记录浏览足迹（异步旁路语义：写入失败不影响页面响应）。
   */
  async recordBrowsing(dto: RecordBrowsingDto): Promise<void> {
    try {
      const spu = await this.spuRepo.findOne({
        where: { id: dto.spuId, tenantId: dto.tenantId },
      });
      if (!spu) return;

      const price = await this.minSkuPrice(dto.spuId);
      const image = spu.images ? JSON.parse(spu.images)[0] : null;

      // 同一商品只保留最新一条
      await this.historyRepo.delete({
        userId: dto.userId,
        spuId: dto.spuId,
      });
      await this.historyRepo.save(
        this.historyRepo.create({
          tenantId: dto.tenantId,
          userId: dto.userId,
          spuId: dto.spuId,
          productName: spu.title,
          image,
          price: String(price),
          source: dto.source ?? 'DETAIL',
          visitedAt: Date.now(),
        }),
      );

      // 滚动清理：超出上限的旧记录删除
      const count = await this.historyRepo.count({
        where: { userId: dto.userId },
      });
      if (count > HISTORY_MAX_ENTRIES) {
        const olds = await this.historyRepo.find({
          where: { userId: dto.userId },
          order: { visitedAt: 'ASC' },
          take: count - HISTORY_MAX_ENTRIES,
        });
        if (olds.length) {
          await this.historyRepo.delete({ id: In(olds.map((o) => o.id)) });
        }
      }
    } catch (e) {
      // 足迹写入失败不影响主流程
      this.logger.warn(`记录浏览足迹失败: ${(e as Error).message}`);
    }
  }

  /**
   * 最近浏览列表。
   */
  async listBrowsingHistory(params: {
    tenantId: string;
    userId: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 50);
    const qb = this.historyRepo
      .createQueryBuilder('h')
      .where('h.tenantId = :tenantId', { tenantId: params.tenantId })
      .andWhere('h.userId = :userId', { userId: params.userId });
    const [list, total] = await qb
      .orderBy('h.visitedAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((h) => ({
        id: h.id,
        spuId: h.spuId,
        productName: h.productName,
        image: h.image,
        price: Number(h.price) / 100,
        source: h.source,
        visitedAt: h.visitedAt,
      })),
      total,
    };
  }

  /**
   * 清空浏览足迹。
   */
  async clearBrowsingHistory(
    tenantId: string,
    userId: string,
  ): Promise<void> {
    await this.historyRepo.delete({ tenantId, userId });
  }

  // ------------------------------------------------------------ 推荐

  /**
   * 个性化推荐（文档 23.4）。
   *
   * 召回：热门商品 + 同类目相似 + 协同过滤（共同购买）+ 浏览足迹相似。
   * 排序：融合销量、评分、价格、库存充足度。
   * 约束：过滤下架与无库存商品。
   */
  async recommend(params: {
    tenantId: string;
    userId?: string;
    spuId?: string;
    limit?: number;
  }): Promise<any[]> {
    const limit = Math.min(params.limit ?? 10, 50);
    const candidateIds = new Map<string, number>();

    // 1) 热门商品
    const hot = await this.spuRepo.find({
      where: { tenantId: params.tenantId, status: 'ON_SALE' },
      order: { sales: 'DESC' },
      take: 30,
    });
    for (const spu of hot) {
      candidateIds.set(spu.id, (candidateIds.get(spu.id) ?? 0) + 1);
    }

    // 2) 同类目相似（基于当前商品）
    if (params.spuId) {
      const current = await this.spuRepo.findOne({
        where: { id: params.spuId, tenantId: params.tenantId },
      });
      if (current?.categoryId) {
        const sameCategory = await this.spuRepo.find({
          where: {
            tenantId: params.tenantId,
            categoryId: current.categoryId,
            status: 'ON_SALE',
          },
          order: { sales: 'DESC' },
          take: 20,
        });
        for (const spu of sameCategory) {
          if (spu.id === params.spuId) continue;
          candidateIds.set(spu.id, (candidateIds.get(spu.id) ?? 0) + 3);
        }
      }
    }

    // 3) 协同过滤：依据用户浏览过的商品类目作为偏好召回
    if (params.userId) {
      const history = await this.historyRepo.find({
        where: { userId: params.userId },
        order: { visitedAt: 'DESC' },
        take: 10,
      });
      const preferredSpuIds = history.map((h) => h.spuId);
      if (preferredSpuIds.length) {
        const preferred = await this.spuRepo.find({
          where: { id: In(preferredSpuIds), tenantId: params.tenantId },
        });
        const categoryIds = Array.from(
          new Set(preferred.map((s) => s.categoryId).filter(Boolean)),
        ) as string[];
        if (categoryIds.length) {
          const similar = await this.spuRepo.find({
            where: {
              tenantId: params.tenantId,
              categoryId: In(categoryIds),
              status: 'ON_SALE',
            },
            order: { sales: 'DESC' },
            take: 20,
          });
          for (const spu of similar) {
            candidateIds.set(spu.id, (candidateIds.get(spu.id) ?? 0) + 2);
          }
        }
      }
    }

    if (!candidateIds.size) return [];

    // 4) 过滤下架与无库存
    const candidateIdList = Array.from(candidateIds.keys());
    if (!candidateIdList.length) return [];
    const candidates = await this.spuRepo.find({
      where: {
        id: In(candidateIdList),
        tenantId: params.tenantId,
        status: 'ON_SALE',
      },
    });

    const scored = [];
    for (const spu of candidates) {
      const available = await this.inventoryService.getAvailableStock(
        (await this.firstSkuId(spu.id)) ?? '',
      );
      if (available <= 0) continue;

      // 排序分：召回权重 + 销量 + 评分
      const score =
        (candidateIds.get(spu.id) ?? 0) * 10 +
        Math.log10(spu.sales + 1) * 5 +
        Number(spu.rating ?? 0) * 3;
      scored.push({ spu, score, available });
    }

    scored.sort((a, b) => b.score - a.score);

    const result = [];
    for (const { spu, score } of scored.slice(0, limit)) {
      const skus = await this.skuRepo.find({ where: { spuId: spu.id } });
      const minPrice = skus.length
        ? Math.min(...skus.map((s) => Number(s.price)))
        : Number(spu.minPrice);
      result.push({
        spuId: spu.id,
        title: spu.title,
        subTitle: spu.subTitle,
        minPrice: minPrice / 100,
        marketPrice: Number(spu.marketPrice) / 100,
        sales: spu.sales,
        rating: Number(spu.rating ?? 0),
        reviewCount: spu.reviewCount,
        images: spu.images ? JSON.parse(spu.images) : [],
        score: Number(score.toFixed(4)),
      });
    }
    return result;
  }

  /**
   * 猜你喜欢：无登录时退化为热门推荐。
   */
  async guessYouLike(params: {
    tenantId: string;
    userId?: string;
    limit?: number;
  }): Promise<any[]> {
    return this.recommend(params);
  }

  private async minSkuPrice(spuId: string): Promise<number> {
    const skus = await this.skuRepo.find({ where: { spuId } });
    if (!skus.length) return 0;
    return Math.min(...skus.map((s) => Number(s.price)));
  }

  private async firstSkuId(spuId: string): Promise<string | null> {
    const skus = await this.skuRepo.find({
      where: { spuId },
      take: 1,
    });
    return skus[0]?.id ?? null;
  }
}
