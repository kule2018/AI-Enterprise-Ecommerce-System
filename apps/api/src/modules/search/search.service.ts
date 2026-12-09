import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Spu } from '../../database/entities/catalog.spu.entity';
import { Sku } from '../../database/entities/catalog.sku.entity';
import { EmbeddingService } from './embedding.service';

export interface SearchParams {
  tenantId: string;
  keyword?: string;
  categoryId?: string;
  brandId?: string;
  minPrice?: number;
  maxPrice?: number;
  page?: number;
  pageSize?: number;
  sortBy?: string;
}

export interface SearchResult {
  list: any[];
  total: number;
  took: number;
  strategy: 'KEYWORD' | 'SEMANTIC' | 'HYBRID';
}

/**
 * 混合搜索服务（文档 3.3）：
 * - 关键词检索：分词 + 过滤 + 排序
 * - 语义检索：Embedding 向量召回
 * - 融合排序：关键词分数 + 语义相似度加权
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);
  /** 语义召回候选集大小 */
  private readonly semanticTopK = 50;
  /** 融合权重：关键词 0.6 / 语义 0.4 */
  private readonly keywordWeight = 0.6;
  private readonly semanticWeight = 0.4;

  constructor(
    @InjectRepository(Spu) private readonly spuRepo: Repository<Spu>,
    @InjectRepository(Sku) private readonly skuRepo: Repository<Sku>,
    private readonly embeddingService: EmbeddingService,
  ) {}

  /**
   * 搜索索引同步（文档 2.5：商品域通过 MQ 事件同步搜索索引）。
   * 计算 SPU 文本向量并落库，语义召回才能命中新上架商品。
   */
  async indexSpu(tenantId: string, spuId: string): Promise<void> {
    const spu = await this.spuRepo.findOne({ where: { id: spuId } });
    if (!spu) {
      this.logger.warn(`索引同步跳过：SPU 不存在 ${spuId}`);
      return;
    }
    const text = [
      spu.title,
      spu.subTitle,
      spu.attributes,
      spu.description,
      spu.specDefinition,
    ]
      .filter(Boolean)
      .join(' ');
    if (!text.trim()) return;
    const vector = await this.embeddingService.embed(text);
    if (!vector?.length) return;
    await this.spuRepo.update({ id: spuId }, { embedding: JSON.stringify(vector) });
    this.logger.debug(`搜索索引已更新：${spuId}`);
  }

  async search(params: SearchParams): Promise<SearchResult> {    const started = Date.now();
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const keyword = (params.keyword ?? '').trim();

    if (!keyword) {
      const result = await this.listOnly(params, page, pageSize);
      return {
        ...result,
        took: Date.now() - started,
        strategy: 'KEYWORD',
      };
    }

    // 1) 关键词召回
    const keywordIds = await this.keywordRecall(params, keyword);

    // 2) 语义召回
    const semanticHits = await this.semanticRecall(params, keyword);

    // 3) 融合排序
    const fused = this.fuse(keywordIds, semanticHits, keyword);

    // 4) 过滤与分页
    const filtered = await this.applyFilters(
      fused.map((f) => f.id),
      params,
    );
    const pageIds = filtered.slice((page - 1) * pageSize, page * pageSize);

    const spus = await this.spuRepo.find({ where: { id: In(pageIds) } });
    const skuMap = await this.loadSkuMap(spus.map((s) => s.id));

    const scoreMap = new Map(fused.map((f) => [f.id, f.score]));
    const list = pageIds
      .map((id) => spus.find((s) => s.id === id))
      .filter(Boolean)
      .map((spu) => {
        const dto = this.toDto(spu!, skuMap.get(spu!.id) ?? []);
        return { ...dto, score: Number((scoreMap.get(spu!.id) ?? 0).toFixed(4)) };
      });

    const strategy =
      semanticHits.length > 0 && keywordIds.length > 0
        ? 'HYBRID'
        : semanticHits.length > 0
          ? 'SEMANTIC'
          : 'KEYWORD';

    return {
      list,
      total: filtered.length,
      took: Date.now() - started,
      strategy,
    };
  }

  private async listOnly(
    params: SearchParams,
    page: number,
    pageSize: number,
  ): Promise<{ list: any[]; total: number }> {
    const qb = this.spuRepo
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: params.tenantId })
      .andWhere('s.status != :draft', { draft: 'DRAFT' });

    if (params.categoryId) {
      qb.andWhere('s.categoryId = :categoryId', {
        categoryId: params.categoryId,
      });
    }
    if (params.brandId) {
      qb.andWhere('s.brandId = :brandId', { brandId: params.brandId });
    }
    if (params.minPrice !== undefined) {
      qb.andWhere('CAST(s.minPrice AS INTEGER) >= :minPrice', {
        minPrice: params.minPrice,
      });
    }
    if (params.maxPrice !== undefined) {
      qb.andWhere('CAST(s.minPrice AS INTEGER) <= :maxPrice', {
        maxPrice: params.maxPrice,
      });
    }
    qb.orderBy('s.sales', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [list, total] = await qb.getManyAndCount();
    const skuMap = await this.loadSkuMap(list.map((s) => s.id));
    return {
      list: list.map((s) => this.toDto(s, skuMap.get(s.id) ?? [])),
      total,
    };
  }

  /** 关键词召回：标题/副标题/属性命中 */
  private async keywordRecall(
    params: SearchParams,
    keyword: string,
  ): Promise<string[]> {
    const qb = this.spuRepo
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: params.tenantId })
      .andWhere('s.status != :draft', { draft: 'DRAFT' })
      .andWhere('(s.title LIKE :kw OR s.subTitle LIKE :kw OR s.description LIKE :kw)', {
        kw: `%${keyword}%`,
      });

    if (params.categoryId) {
      qb.andWhere('s.categoryId = :categoryId', {
        categoryId: params.categoryId,
      });
    }
    if (params.brandId) {
      qb.andWhere('s.brandId = :brandId', { brandId: params.brandId });
    }

    const rows = await qb
      .orderBy('s.sales', 'DESC')
      .limit(this.semanticTopK)
      .getMany();
    return rows.map((r) => r.id);
  }

  /** 语义召回：向量余弦相似度 TopK */
  private async semanticRecall(
    params: SearchParams,
    keyword: string,
  ): Promise<{ id: string; similarity: number }[]> {
    const queryVector = await this.embeddingService.embed(keyword);
    if (!queryVector?.length) return [];

    const candidates = await this.spuRepo
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: params.tenantId })
      .andWhere('s.status != :draft', { draft: 'DRAFT' })
      .andWhere('s.embedding IS NOT NULL')
      .limit(500)
      .getMany();

    const hits: { id: string; similarity: number }[] = [];
    for (const spu of candidates) {
      if (!spu.embedding) continue;
      let vector: number[];
      try {
        vector = JSON.parse(spu.embedding);
      } catch {
        continue;
      }
      const similarity = this.cosineSimilarity(queryVector, vector);
      if (similarity > 0.1) {
        hits.push({ id: spu.id, similarity });
      }
    }
    hits.sort((a, b) => b.similarity - a.similarity);
    return hits.slice(0, this.semanticTopK);
  }

  /** 融合排序：关键词命中分 + 语义相似度分 */
  private fuse(
    keywordIds: string[],
    semanticHits: { id: string; similarity: number }[],
    keyword: string,
  ): { id: string; score: number }[] {
    const scoreMap = new Map<string, number>();

    keywordIds.forEach((id, idx) => {
      const rankScore = 1 - idx / Math.max(keywordIds.length, 1);
      scoreMap.set(id, (scoreMap.get(id) ?? 0) + this.keywordWeight * rankScore);
    });

    for (const hit of semanticHits) {
      const semanticScore = this.semanticWeight * hit.similarity;
      scoreMap.set(
        hit.id,
        (scoreMap.get(hit.id) ?? 0) + semanticScore,
      );
    }

    return Array.from(scoreMap.entries())
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score);
  }

  private async applyFilters(
    ids: string[],
    params: SearchParams,
  ): Promise<string[]> {
    if (!ids.length) return [];
    const qb = this.spuRepo
      .createQueryBuilder('s')
      .where('s.id IN (:...ids)', { ids })
      .andWhere('s.tenantId = :tenantId', { tenantId: params.tenantId });

    if (params.minPrice !== undefined) {
      qb.andWhere('CAST(s.minPrice AS INTEGER) >= :minPrice', {
        minPrice: params.minPrice,
      });
    }
    if (params.maxPrice !== undefined) {
      qb.andWhere('CAST(s.minPrice AS INTEGER) <= :maxPrice', {
        maxPrice: params.maxPrice,
      });
    }
    const rows = await qb.getMany();
    const filtered = rows.map((r) => r.id);

    if (params.sortBy === 'price_asc') {
      const spus = await this.spuRepo.find({ where: { id: In(filtered) } });
      filtered.sort(
        (a, b) =>
          Number(spus.find((s) => s.id === a)?.minPrice ?? 0) -
          Number(spus.find((s) => s.id === b)?.minPrice ?? 0),
      );
    } else if (params.sortBy === 'price_desc') {
      const spus = await this.spuRepo.find({ where: { id: In(filtered) } });
      filtered.sort(
        (a, b) =>
          Number(spus.find((s) => s.id === b)?.minPrice ?? 0) -
          Number(spus.find((s) => s.id === a)?.minPrice ?? 0),
      );
    } else if (params.sortBy === 'sales') {
      const spus = await this.spuRepo.find({ where: { id: In(filtered) } });
      filtered.sort(
        (a, b) =>
          (spus.find((s) => s.id === b)?.sales ?? 0) -
          (spus.find((s) => s.id === a)?.sales ?? 0),
      );
    }
    return filtered;
  }

  private async loadSkuMap(
    spuIds: string[],
  ): Promise<Map<string, any[]>> {
    const map = new Map<string, any[]>();
    if (!spuIds.length) return map;
    const skus = await this.skuRepo.find({ where: { spuId: In(spuIds) } });
    for (const sku of skus) {
      const list = map.get(sku.spuId) ?? [];
      list.push({
        id: sku.id,
        name: sku.name,
        price: Number(sku.price) / 100,
        stock: sku.stock,
        specs: sku.specs ? JSON.parse(sku.specs) : {},
      });
      map.set(sku.spuId, list);
    }
    return map;
  }

  private toDto(spu: Spu, skus: any[]) {
    return {
      id: spu.id,
      title: spu.title,
      subTitle: spu.subTitle,
      minPrice: Number(spu.minPrice) / 100,
      marketPrice: Number(spu.marketPrice) / 100,
      sales: spu.sales,
      categoryId: spu.categoryId,
      brandId: spu.brandId,
      images: spu.images ? JSON.parse(spu.images) : [],
      skus,
    };
  }

  /** 余弦相似度 */
  private cosineSimilarity(a: number[], b: number[]): number {
    const len = Math.min(a.length, b.length);
    if (len === 0) return 0;
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < len; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
  }
}
