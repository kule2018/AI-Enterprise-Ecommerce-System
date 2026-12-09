import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { ReviewAiService } from './review-ai.service';

/** 评价 AI 摘要与问答控制器（文档 21.5） */
@Controller('reviews/ai')
export class ReviewAiController {
  constructor(private readonly reviewAiService: ReviewAiService) {}

  /** 商品评价摘要（不存在时按需生成） */
  @RequirePermissions('review:list')
  @Get('summary/:spuId')
  async summary(@Param('spuId') spuId: string, @CurrentUser() user: AuthUser) {
    return this.reviewAiService.getSummary(user.tenantId, spuId);
  }

  /** 强制重新生成摘要 */
  @RequirePermissions('review:manage')
  @Post('summary/:spuId/regenerate')
  async regenerate(@Param('spuId') spuId: string, @CurrentUser() user: AuthUser) {
    return this.reviewAiService.generateSummary(user.tenantId, spuId);
  }

  /** 评价问答 */
  @RequirePermissions('review:ask')
  @Post('ask')
  async ask(
    @CurrentUser() user: AuthUser,
    @Body() body: { spuId: string; question: string; compareSpuId?: string },
  ) {
    return this.reviewAiService.answerQuestion({
      tenantId: user.tenantId,
      userId: user.userId,
      ...body,
    });
  }

  /** 问答历史 */
  @RequirePermissions('review:list')
  @Get('questions')
  async questions(
    @CurrentUser() user: AuthUser,
    @Query('spuId') spuId: string,
  ) {
    return this.reviewAiService.listQuestions(user.tenantId, spuId);
  }
}
