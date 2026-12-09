import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { ReviewService } from './review.service';

export class CreateReviewDto {
  orderId: string;
  orderItemId: string;
  score: number;
  dimensionScores?: Record<string, number>;
  content?: string;
  mediaUrls?: string[];
  anonymous?: boolean;
  parentReviewId?: string;
}

export class AuditReviewDto {
  approved: boolean;
  remark?: string;
}

@Controller('reviews')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  /** 买家：发表评价 / 追评 */
  @Post()
  async create(@Body() dto: CreateReviewDto, @CurrentUser() user: AuthUser) {
    return this.reviewService.create({
      ...dto,
      userId: user.userId,
    });
  }

  /** 买家：可评价的订单行 */
  @Get('reviewable')
  async reviewable(@CurrentUser() user: AuthUser) {
    return this.reviewService.listReviewableItems(user.tenantId, user.userId);
  }

  /** 买家：我的评价列表（仅本人） */
  @Get('mine')
  async mine(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.reviewService.list({
      tenantId: user.tenantId,
      userId: user.userId,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 商品评价列表（前台展示） */
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('spuId') spuId?: string,
    @Query('orderId') orderId?: string,
    @Query('hasMedia') hasMedia?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.reviewService.list({
      tenantId: user.tenantId,
      spuId,
      orderId,
      hasMedia: hasMedia === 'true' ? true : undefined,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 商品评分聚合 */
  @Get('aggregate/:spuId')
  async aggregate(@Param('spuId') spuId: string) {
    return this.reviewService.aggregate(spuId);
  }

  /** 运营：待审核评价列表 */
  @RequirePermissions('review:audit')
  @Get('audit/pending')
  async pending(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.reviewService.list({
      tenantId: user.tenantId,
      auditStatus: 'PENDING',
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 运营：审核评价 */
  @RequirePermissions('review:audit')
  @Post(':id/audit')
  async audit(
    @Param('id') id: string,
    @Body() dto: AuditReviewDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reviewService.audit(
      id,
      user.userId,
      dto.approved,
      dto.remark,
    );
  }

  /** 商家：回复评价 */
  @RequirePermissions('review:reply')
  @Post(':id/reply')
  async reply(
    @Param('id') id: string,
    @Body() body: { content: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.reviewService.reply(id, body?.content ?? '');
  }

  /** 标记「有用」 */
  @Post(':id/helpful')
  async helpful(@Param('id') id: string) {
    return this.reviewService.markHelpful(id);
  }
}
