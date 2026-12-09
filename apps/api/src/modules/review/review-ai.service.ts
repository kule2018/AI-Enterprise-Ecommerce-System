import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Review } from '../../database/entities/review.review.entity';
import { ReviewSummary } from '../../database/entities/review.review-summary.entity';
import { ReviewQuestion } from '../../database/entities/review.review-question.entity';
import { Spu } from '../../database/entities/catalog.spu.entity';

/**
 * 评价摘要与评价问答（文档 21.5）。
 *
 * 当前为本地确定性实现（local-v1）：基于关键词频次做文本聚类与检索。
 * 评价不参与风控决策与定价，仅作展示与推荐特征。
 * 接入模型时仅替换算法内部实现，接口契约与引用来源格式保持不变。
 */

/** 中文停用词与常见无意义词 */
const STOP_WORDS = new Set([
  '这个', '那个', '一个', '商品', '东西', '产品', '非常', '比较', '真的', '感觉',
  '就是', '但是', '而且', '已经', '可以', '没有', '还是', '自己', '我们', '你们',
  '之后', '之前', '时候', '现在', '觉得', '认为', '购买', '收到', '使用', '评价',
  '不错', '一般', '还行', '很好', '满意', '喜欢', '推荐', '其他', '什么', '怎么',
]);

const POSITIVE_HINTS = new Set([
  '质量', '做工', '便宜', '划算', '快递', '物流', '速度', '服务', '态度', '外观',
  '好看', '实用', '便宜', '给力', '正品', '包装', '性价比', '舒服', '满意',
]);

const NEGATIVE_HINTS = new Set([
  '质量', '做工', '破损', '瑕疵', '色差', '味道', '慢', '退货', '客服', '售后',
  '差', '问题', '失望', '不值', '贵', '客服', '物流', '包装', '尺寸',
]);

interface KeywordStat {
  word: string;
  count: number;
}

/** 简易中文分词：按非中文/字母数字切分，过滤停用词与单字 */
function tokenize(text: string): string[] {
  if (!text) return [];
  const raw = text.match(/[\u4e00-\u9fa5]{2,6}|[a-zA-Z0-9]{2,20}/g) ?? [];
  return raw.filter((w) => !STOP_WORDS.has(w) && w.length >= 2);
}

function topKeywords(texts: string[], limit = 10): KeywordStat[] {
  const freq = new Map<string, number>();
  for (const text of texts) {
    for (const word of tokenize(text)) {
      freq.set(word, (freq.get(word) ?? 0) + 1);
    }
  }
  return Array.from(freq.entries())
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

@Injectable()
export class ReviewAiService {
  private readonly logger = new Logger(ReviewAiService.name);

  constructor(
    @InjectRepository(Review) private readonly reviewRepo: Repository<Review>,
    @InjectRepository(ReviewSummary)
    private readonly summaryRepo: Repository<ReviewSummary>,
    @InjectRepository(ReviewQuestion)
    private readonly questionRepo: Repository<ReviewQuestion>,
    @InjectRepository(Spu) private readonly spuRepo: Repository<Spu>,
  ) {}

  /** 取已审核通过的主评价（不参与风控与定价） */
  private async approvedReviews(spuId: string): Promise<Review[]> {
    return this.reviewRepo.find({
      where: { spuId, auditStatus: 'APPROVED', isAppend: false },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * 生成评价摘要：基于评价文本关键词聚类，输出优缺点摘要。
   * 按 tenantId + spuId 幂等 upsert。
   */
  async generateSummary(tenantId: string, spuId: string): Promise<ReviewSummary> {
    const reviews = await this.approvedReviews(spuId);
    if (!reviews.length) {
      throw new NotFoundException('暂无评价数据，无法生成摘要');
    }

    const positive = reviews.filter((r) => r.score >= 4);
    const negative = reviews.filter((r) => r.score <= 2);
    const allTexts = reviews.map((r) => r.content ?? '').filter(Boolean);
    const positiveTexts = positive.map((r) => r.content ?? '').filter(Boolean);
    const negativeTexts = negative.map((r) => r.content ?? '').filter(Boolean);

    // 关键词提取：高频词中与正面/负面提示词匹配优先，其余按频次
    const positiveKeywords = this.pickKeywords(topKeywords(positiveTexts, 20), POSITIVE_HINTS, 10);
    const negativeKeywords = this.pickKeywords(topKeywords(negativeTexts, 20), NEGATIVE_HINTS, 10);
    const avgScore = Math.round((reviews.reduce((s, r) => s + r.score, 0) / reviews.length) * 10);

    const positiveText = positiveKeywords.length ? positiveKeywords.join('、') : '整体表现稳定';
    const negativeText = negativeKeywords.length ? negativeKeywords.join('、') : '暂无明显集中问题';
    const summary = `综合评分 ${(avgScore / 10).toFixed(1)}/5（${reviews.length} 条评价）。`
      + `优点集中在 ${positiveText}；不足主要在于 ${negativeText}。`;

    const existing = await this.summaryRepo.findOne({ where: { tenantId, spuId } });
    if (existing) {
      existing.avgScore = avgScore;
      existing.totalCount = reviews.length;
      existing.positiveCount = positive.length;
      existing.negativeCount = negative.length;
      existing.positiveKeywords = JSON.stringify(positiveKeywords);
      existing.negativeKeywords = JSON.stringify(negativeKeywords);
      existing.summary = summary;
      existing.summaryVersion += 1;
      return this.summaryRepo.save(existing);
    }

    return this.summaryRepo.save(
      this.summaryRepo.create({
        tenantId,
        spuId,
        avgScore,
        totalCount: reviews.length,
        positiveCount: positive.length,
        negativeCount: negative.length,
        positiveKeywords: JSON.stringify(positiveKeywords),
        negativeKeywords: JSON.stringify(negativeKeywords),
        summary,
        summaryVersion: 1,
        status: 'ACTIVE',
      }),
    );
  }

  private pickKeywords(stats: KeywordStat[], hints: Set<string>, limit: number): string[] {
    const matched = stats.filter((s) => hints.has(s.word)).map((s) => s.word);
    const rest = stats.filter((s) => !hints.has(s.word)).map((s) => s.word);
    return Array.from(new Set([...matched, ...rest])).slice(0, limit);
  }

  /** 取摘要（不存在时按需生成） */
  async getSummary(tenantId: string, spuId: string): Promise<ReviewSummary> {
    const existing = await this.summaryRepo.findOne({ where: { tenantId, spuId } });
    return existing ?? this.generateSummary(tenantId, spuId);
  }

  /**
   * 评价问答：基于评价文本检索，生成带引用来源的答案。
   */
  async answerQuestion(dto: {
    tenantId: string;
    spuId: string;
    userId: string;
    question: string;
    compareSpuId?: string;
  }): Promise<ReviewQuestion> {
    if (!dto.question?.trim()) {
      throw new NotFoundException('问题不能为空');
    }
    const reviews = await this.approvedReviews(dto.spuId);
    if (!reviews.length) {
      throw new NotFoundException('暂无评价数据，无法回答问题');
    }

    const queryWords = tokenize(dto.question);
    const scored = reviews
      .map((r) => {
        const text = r.content ?? '';
        const words = tokenize(text);
        const score = queryWords.reduce((sum, w) => sum + (words.includes(w) ? 1 : 0), 0);
        return { review: r, score };
      })
      .filter((item) => item.score > 0 || queryWords.length === 0)
      .sort((a, b) => b.score - a.score || b.review.helpfulCount - a.review.helpfulCount)
      .slice(0, 5);

    const selected = scored.length ? scored : reviews.slice(0, 3);
    const avgScore = Math.round((reviews.reduce((s, r) => s + r.score, 0) / reviews.length) * 10) / 10;
    const citations = selected.map((item) => ({
      reviewId: item.review.id,
      excerpt: (item.review.content ?? '').slice(0, 120),
      score: item.review.score,
    }));
    const keywords = topKeywords(selected.map((s) => s.review.content ?? ''), 5).map((k) => k.word);

    let answer = `根据 ${reviews.length} 条已通过审核的评价，该商品综合评分 ${avgScore}/5。`
      + `买家高频提到：${keywords.join('、') || '暂无明显集中评价'}。`;
    if (citations.length) {
      answer += `以下是相关评价摘要：${citations.map((c) => `「${c.excerpt}」`).join(' ')}`;
    }

    // 对比商品：应用层批量查询，不跨域 JOIN
    let relatedSpuIds: string[] = [];
    if (dto.compareSpuId) {
      const compareReviews = await this.approvedReviews(dto.compareSpuId);
      if (compareReviews.length) {
        const compareAvg = Math.round(
          (compareReviews.reduce((s, r) => s + r.score, 0) / compareReviews.length) * 10,
        ) / 10;
        answer += ` 对比商品评分 ${compareAvg}/5（${compareReviews.length} 条评价）。`;
        relatedSpuIds = [dto.compareSpuId];
      }
    }

    const saved = await this.questionRepo.save(
      this.questionRepo.create({
        tenantId: dto.tenantId,
        spuId: dto.spuId,
        userId: dto.userId,
        question: dto.question,
        answer,
        citations: JSON.stringify(citations),
        relatedSpuIds: JSON.stringify(relatedSpuIds),
        status: 'ANSWERED',
        model: 'local-v1',
      }),
    );

    this.logger.log(`评价问答已生成: ${saved.id}，引用 ${citations.length} 条评价`);
    return saved;
  }

  /** 问答历史 */
  async listQuestions(tenantId: string, spuId: string): Promise<ReviewQuestion[]> {
    return this.questionRepo.find({
      where: { tenantId, spuId },
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }
}
