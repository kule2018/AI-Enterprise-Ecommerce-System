import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  CurrentUser,
  Public,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { AiToolService } from './ai-tool.service';
import { ProposalService } from './proposal.service';
import { AiSessionService } from './ai-session.service';

export class ConfirmProposalDto {
  oneTimeTicket: string;
}

/**
 * 内部工具 API：仅供 AI Agent 平面调用（需内部令牌）。
 * 读工具与写提案工具在此处严格分离。
 */
@Controller('ai/tools')
export class AiToolController {
  constructor(private readonly toolService: AiToolService) {}

  private assert(token?: string): void {
    this.toolService.assertInternalToken(token);
  }

  /** 统一补全 tenantId/userId/sessionId */
  private async ctx(body: any) {
    return this.toolService.resolveContext({
      tenantId: body?.tenantId,
      userId: body?.userId,
      sessionId: body?.sessionId,
      traceId: body?.traceId,
    });
  }

  // ------------------------------------------------------------ 读工具

  @Public()
  @Post('search-products')
  async searchProducts(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.searchProducts({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  @Public()
  @Post('search-knowledge')
  async searchKnowledge(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.searchKnowledge({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  @Public()
  @Post('get-product')
  async getProduct(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.getProduct({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  @Public()
  @Post('get-order')
  async getOrder(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.getOrder({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  @Public()
  @Post('get-stock')
  async getStock(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.getStock(body);
  }

  @Public()
  @Post('get-logistics')
  async getLogistics(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.getLogistics(body);
  }

  @Public()
  @Post('compare-price')
  async comparePrice(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.comparePrice({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  @Public()
  @Post('get-cart')
  async getCart(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.getCart({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  @Public()
  @Post('get-coupons')
  async getCoupons(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.getCoupons({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  // -------------------------------------------- 写工具（只生成提案）

  @Public()
  @Post('proposals/add-to-cart')
  async proposeAddToCart(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.proposeAddToCart({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  @Public()
  @Post('proposals/claim-coupon')
  async proposeClaimCoupon(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.proposeClaimCoupon({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  @Public()
  @Post('proposals/submit-order')
  async proposeSubmitOrder(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.proposeSubmitOrder({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  @Public()
  @Post('proposals/apply-refund')
  async proposeRefund(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.proposeRefund({
      ...body,
      ...(await this.ctx(body)),
    });
  }

  @Public()
  @Post('proposals/cancel-order')
  async proposeCancelOrder(
    @Headers('x-internal-token') token: string,
    @Body() body: any,
  ) {
    this.assert(token);
    return this.toolService.proposeCancelOrder({
      ...body,
      ...(await this.ctx(body)),
    });
  }
}

/**
 * 提案确认 API：用户在前端确认，由业务链路幂等执行。
 */
@Controller('ai/proposals')
export class ProposalController {
  constructor(private readonly proposalService: ProposalService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('sessionId') sessionId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.proposalService.list({
      tenantId: user.tenantId,
      userId: user.userId,
      sessionId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @Get(':id')
  async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    const proposal = await this.proposalService.get(id, user.userId);
    return proposal;
  }

  @Post(':id/confirm')
  async confirm(
    @Param('id') id: string,
    @Body() dto: ConfirmProposalDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.proposalService.confirm(id, user.userId, dto.oneTimeTicket);
  }

  @Post(':id/reject')
  async reject(
    @Param('id') id: string,
    @Body() dto: { reason?: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.proposalService.reject(id, user.userId, dto.reason);
  }

  /** 高风险提案的人工审批闸门（文档 10.1 审批流不可越过） */
  @RequirePermissions('proposal:audit')
  @Post(':id/approve')
  async approve(
    @Param('id') id: string,
    @Body() dto: { approved: boolean; remark?: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.proposalService.approve(
      id,
      user.userId,
      dto.approved !== false,
      dto.remark,
    );
  }

  /** 待审批提案列表（运营/风控视角） */
  @RequirePermissions('proposal:audit')
  @Get('audit/pending')
  async pendingApprovals(@CurrentUser() user: AuthUser) {
    return this.proposalService.list({
      tenantId: user.tenantId,
      status: 'PENDING_APPROVAL',
      page: 1,
      pageSize: 50,
    });
  }
}

/** AI 会话与知识库管理 */
@Controller('ai')
export class AiSessionController {
  constructor(private readonly sessionService: AiSessionService) {}

  @Get('sessions')
  async sessions(@CurrentUser() user: AuthUser) {
    return this.sessionService.listSessions(user.tenantId, user.userId);
  }

  /** 会话上下文：滑动窗口 + 摘要压缩（文档 10.3） */
  @Get('sessions/:id/messages')
  async sessionMessages(@Param('id') id: string) {
    return this.sessionService.getContext(id);
  }

  @RequirePermissions('ai:knowledge')
  @Post('knowledge/search')
  async searchKnowledge(
    @Body() body: { query: string; topK?: number },
    @CurrentUser() user: AuthUser,
  ) {
    return this.sessionService.searchKnowledge(
      user.tenantId,
      body.query,
      body.topK,
    );
  }

  @RequirePermissions('ai:knowledge')
  @Get('knowledge')
  async knowledge(@CurrentUser() user: AuthUser) {
    return this.sessionService.listKnowledge(user.tenantId);
  }

  @RequirePermissions('ai:knowledge')
  @Post('knowledge')
  async createKnowledge(
    @Body() body: { title: string; content: string; type?: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.sessionService.createKnowledge({ ...body, tenantId: user.tenantId });
  }
}
