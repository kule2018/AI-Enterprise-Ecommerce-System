import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { SplitService, UpsertSplitRuleDto } from './split.service';

/** 分账记录控制器（文档 28.3） */
@Controller('billing/splits')
export class SplitController {
  constructor(private readonly splitService: SplitService) {}

  /** 分账记录列表 */
  @RequirePermissions('billing:list')
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('orderId') orderId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.splitService.listSplits({
      tenantId: user.tenantId,
      orderId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 为订单生成待分账记录 */
  @RequirePermissions('billing:manage')
  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: { orderId: string; orderNo: string; payAmount: number; merchantId?: string },
  ) {
    return this.splitService.createPendingSplit({
      tenantId: user.tenantId,
      ...body,
    });
  }

  /** 确认分账（履约完成或售后期满后调用） */
  @RequirePermissions('billing:manage')
  @Post('confirm')
  async confirm(
    @CurrentUser() user: AuthUser,
    @Body() body: { orderId: string },
  ) {
    return this.splitService.confirmSplit(body.orderId, user.userId);
  }
}

/** 分账规则控制器 */
@Controller('billing/split-rules')
export class SplitRuleController {
  constructor(private readonly splitService: SplitService) {}

  @RequirePermissions('billing:list')
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('merchantId') merchantId?: string,
    @Query('status') status?: string,
  ) {
    return this.splitService.listRules({
      tenantId: user.tenantId,
      merchantId,
      status,
    });
  }

  /** 新增规则版本（不覆盖历史） */
  @RequirePermissions('billing:manage')
  @Post()
  async upsert(@CurrentUser() user: AuthUser, @Body() dto: UpsertSplitRuleDto) {
    return this.splitService.upsertRule({ ...dto, tenantId: user.tenantId });
  }
}
