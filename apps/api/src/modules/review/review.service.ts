import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Review } from '../../database/entities/review.review.entity';
import { Order } from '../../database/entities/order.order.entity';
import { OrderItem } from '../../database/entities/order.order-item.entity';
import { Spu } from '../../database/entities/catalog.spu.entity';
import { OrderStatus } from '../../common/constants/enums';
import { generateBizNo } from '../../common/utils/id';

export interface CreateReviewDto {
  orderId: string;
  orderItemId: string;
  userId: string;
  score: number;
  dimensionScores?: Record<string, number>;
  content?: string;
  mediaUrls?: string[];
  anonymous?: boolean;
  /** 追评：关联主评价 id */
  parentReviewId?: string;
}

export interface ReviewQuery {
  tenantId: string;
  spuId?: string;
  userId?: string;
  orderId?: string;
  auditStatus?: string;
  hasMedia?: boolean;
  page?: number;
  pageSize?: number;
}

/** 评价窗口：订单完成后 N 天内可评价 */
const REVIEW_WINDOW_DAYS = 30;

/**
 * 评价服务（文档 21 章）。
 *
 * 资格：仅已完成且未退款的订单行可评价；同一订单行重复评价被拒绝。
 * 聚合：评分与评价数按商品维度聚合，供列表展示与推荐使用。
 */
@Injectable()
export class ReviewService {
  private readonly logger = new Logger(ReviewService.name);

  constructor(
    @InjectRepository(Review) private readonly reviewRepo: Repository<Review>,
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly itemRepo: Repository<OrderItem>,
    @InjectRepository(Spu) private readonly spuRepo: Repository<Spu>,
  ) {}

  /**
   * 发表评价。
   */
  async create(dto: CreateReviewDto): Promise<Review> {
    const order = await this.orderRepo.findOne({
      where: { id: dto.orderId },
    });
    if (!order) throw new NotFoundException('订单不存在');
    if (order.userId !== dto.userId) {
      throw new BadRequestException('无权对该订单发表评价');
    }
    if (
      ![OrderStatus.COMPLETED, OrderStatus.RECEIVED].includes(order.status)
    ) {
      throw new BadRequestException(
        `当前订单状态不支持评价: ${order.status}`,
      );
    }

    // 评价窗口
    const completedAt = order.completedAt ?? order.updatedAt;
    const deadline =
      completedAt.getTime() + REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    if (deadline < Date.now()) {
      throw new BadRequestException('已超过评价期限，无法发表评价');
    }

    const item = await this.itemRepo.findOne({
      where: { id: dto.orderItemId },
    });
    if (!item || item.orderId !== dto.orderId) {
      throw new NotFoundException('订单明细不存在');
    }
    // 已退款的订单行不可评价
    if (Number(item.refundedAmount ?? 0) > 0) {
      throw new BadRequestException('该商品已退款，无法评价');
    }

    // 追评校验
    const isAppend = Boolean(dto.parentReviewId);
    if (isAppend) {
      const parent = await this.reviewRepo.findOne({
        where: { id: dto.parentReviewId },
      });
      if (!parent || parent.orderItemId !== dto.orderItemId) {
        throw new BadRequestException('追评关联的原评价不存在');
      }
    } else {
      // 主评价唯一：同一订单行不可重复评价
      const existing = await this.reviewRepo.findOne({
        where: {
          orderItemId: dto.orderItemId,
          userId: dto.userId,
          isAppend: false,
        },
      });
      if (existing) {
        throw new BadRequestException('该商品已评价，可发表追评');
      }
    }

    if (!dto.score || dto.score < 1 || dto.score > 5) {
      throw new BadRequestException('评分必须在 1 到 5 之间');
    }

    const spu = item.spuId
      ? await this.spuRepo.findOne({ where: { id: item.spuId } })
      : null;

    const review = await this.reviewRepo.save(
      this.reviewRepo.create({
        tenantId: order.tenantId,
        orderId: order.id,
        orderItemId: dto.orderItemId,
        userId: dto.userId,
        spuId: item.spuId ?? '',
        skuId: item.skuId,
        productName: item.productName,
        skuName: item.skuName,
        image: item.image,
        score: dto.score,
        dimensionScores: dto.dimensionScores
          ? JSON.stringify(dto.dimensionScores)
          : null,
        content: dto.content ?? null,
        mediaUrls: dto.mediaUrls ? JSON.stringify(dto.mediaUrls) : null,
        anonymous: dto.anonymous ?? false,
        isAppend,
        parentReviewId: dto.parentReviewId ?? null,
        // 待审核内容不计入聚合，审核通过后再更新商品评分
        auditStatus: 'PENDING',
      }),
    );

    this.logger.log(
      `用户发表评价 ${review.id}，商品 ${review.spuId}，评分 ${review.score}`,
    );
    return review;
  }

  /**
   * 审核评价（文档 21.3）。通过后刷新商品评分聚合。
   */
  async audit(
    reviewId: string,
    auditorId: string,
    approved: boolean,
    remark?: string,
  ): Promise<Review> {
    const review = await this.reviewRepo.findOne({ where: { id: reviewId } });
    if (!review) throw new NotFoundException('评价不存在');
    if (review.auditStatus !== 'PENDING') {
      throw new BadRequestException(
        `评价状态不允许审核: ${review.auditStatus}`,
      );
    }

    review.auditStatus = approved ? 'APPROVED' : 'REJECTED';
    review.auditorId = auditorId;
    review.auditedAt = new Date();
    review.auditRemark = remark ?? null;
    const saved = await this.reviewRepo.save(review);

    if (approved && saved.spuId) {
      await this.refreshSpuAggregate(saved.spuId);
    }
    return saved;
  }

  /**
   * 商家回复评价。
   */
  async reply(reviewId: string, content: string): Promise<Review> {
    const review = await this.reviewRepo.findOne({ where: { id: reviewId } });
    if (!review) throw new NotFoundException('评价不存在');
    if (review.auditStatus !== 'APPROVED') {
      throw new BadRequestException('仅已通过的评价可以回复');
    }
    review.merchantReply = content;
    review.merchantRepliedAt = new Date();
    return this.reviewRepo.save(review);
  }

  /**
   * 标记「有用」。
   */
  async markHelpful(reviewId: string): Promise<Review> {
    const review = await this.reviewRepo.findOne({ where: { id: reviewId } });
    if (!review) throw new NotFoundException('评价不存在');
    if (review.auditStatus !== 'APPROVED') {
      throw new BadRequestException('仅已通过的评价可以标记');
    }
    review.helpfulCount += 1;
    return this.reviewRepo.save(review);
  }

  /**
   * 刷新商品评分聚合（评分、评价数写入 SPU）。
   */
  private async refreshSpuAggregate(spuId: string): Promise<void> {
    const agg = await this.reviewRepo
      .createQueryBuilder('r')
      .select('COUNT(r.id)', 'count')
      .addSelect('AVG(r.score)', 'avgScore')
      .where('r.spuId = :spuId', { spuId })
      .andWhere('r.auditStatus = :status', { status: 'APPROVED' })
      .andWhere('r.isAppend = :isAppend', { isAppend: false })
      .getRawOne();

    await this.spuRepo.update(
      { id: spuId },
      {
        reviewCount: Number(agg?.count ?? 0),
        rating: Number(Number(agg?.avgScore ?? 0).toFixed(2)),
      },
    );  }

  /**
   * 商品评分聚合查询。
   */
  async aggregate(spuId: string): Promise<{
    reviewCount: number;
    rating: number;
    distribution: Record<string, number>;
  }> {
    const rows = await this.reviewRepo.find({
      where: { spuId, auditStatus: 'APPROVED' },
    });
    const main = rows.filter((r) => !r.isAppend);
    const distribution: Record<string, number> = {
      '5': 0,
      '4': 0,
      '3': 0,
      '2': 0,
      '1': 0,
    };
    let sum = 0;
    for (const r of main) {
      distribution[String(r.score)] = (distribution[String(r.score)] ?? 0) + 1;
      sum += r.score;
    }
    return {
      reviewCount: main.length,
      rating: main.length ? Number((sum / main.length).toFixed(2)) : 0,
      distribution,
    };
  }

  /**
   * 评价列表查询。
   */
  async list(query: ReviewQuery): Promise<{ list: any[]; total: number }> {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 100);
    const qb = this.reviewRepo
      .createQueryBuilder('r')
      .where('r.tenantId = :tenantId', { tenantId: query.tenantId });

    if (query.spuId) qb.andWhere('r.spuId = :spuId', { spuId: query.spuId });
    if (query.userId) {
      qb.andWhere('r.userId = :userId', { userId: query.userId });
    }
    if (query.orderId) {
      qb.andWhere('r.orderId = :orderId', { orderId: query.orderId });
    }
    if (query.auditStatus) {
      qb.andWhere('r.auditStatus = :auditStatus', {
        auditStatus: query.auditStatus,
      });
    }
    if (query.hasMedia) {
      qb.andWhere('r.mediaUrls IS NOT NULL');
    }

    const [list, total] = await qb
      .orderBy('r.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return {
      list: list.map((r) => ({
        id: r.id,
        orderId: r.orderId,
        orderItemId: r.orderItemId,
        userId: r.anonymous ? null : r.userId,
        spuId: r.spuId,
        productName: r.productName,
        skuName: r.skuName,
        image: r.image,
        score: r.score,
        dimensionScores: r.dimensionScores
          ? JSON.parse(r.dimensionScores)
          : null,
        content: r.content,
        mediaUrls: r.mediaUrls ? JSON.parse(r.mediaUrls) : [],
        anonymous: r.anonymous,
        isAppend: r.isAppend,
        merchantReply: r.merchantReply,
        merchantRepliedAt: r.merchantRepliedAt,
        auditStatus: r.auditStatus,
        helpfulCount: r.helpfulCount,
        createdAt: r.createdAt,
      })),
      total,
    };
  }

  /**
   * 可评价的订单行（订单完成后开放）。
   */
  async listReviewableItems(
    tenantId: string,
    userId: string,
  ): Promise<any[]> {
    const orders = await this.orderRepo.find({
      where: {
        tenantId,
        userId,
        status: In([OrderStatus.COMPLETED, OrderStatus.RECEIVED]),
      },
    });
    if (!orders.length) return [];

    const items = await this.itemRepo.find({
      where: { orderId: In(orders.map((o) => o.id)) },
    });
    const reviewed = await this.reviewRepo.find({
      where: {
        orderItemId: In(items.map((i) => i.id)),
        isAppend: false,
      },
    });
    const reviewedItemIds = new Set(reviewed.map((r) => r.orderItemId));

    const orderMap = new Map(orders.map((o) => [o.id, o]));
    return items
      .filter((i) => !reviewedItemIds.has(i.id))
      .map((i) => ({
        orderId: i.orderId,
        orderNo: orderMap.get(i.orderId)?.orderNo ?? null,
        orderItemId: i.id,
        productName: i.productName,
        skuName: i.skuName,
        image: i.image,
        quantity: i.quantity,
        refunded: Number(i.refundedAmount ?? 0) > 0,
      }));
  }
}
