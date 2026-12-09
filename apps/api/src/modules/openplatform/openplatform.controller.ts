import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import {
  CurrentUser,
  Public,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { OpenPlatformService, OPEN_SCOPES, WEBHOOK_EVENTS } from './openplatform.service';

export class CreateOpenAppDto {
  name: string;
  type?: string;
  scopes?: string[];
  callbackWhitelist?: string[];
  rateLimitPerMinute?: number;
  dailyQuota?: number;
}

export class UpdateOpenAppDto {
  name?: string;
  scopes?: string[];
  callbackWhitelist?: string[];
  rateLimitPerMinute?: number;
  dailyQuota?: number;
  status?: string;
}

export class IssueTokenDto {
  appKey: string;
  appSecret: string;
  scopes?: string[];
}

export class RefreshTokenDto {
  refreshToken: string;
}

export class SubscribeWebhookDto {
  appId: string;
  eventType: string;
  callbackUrl: string;
  description?: string;
}

export class DispatchEventDto {
  eventType: string;
  data: Record<string, any>;
}

@Controller('open-apps')
export class OpenAppController {
  constructor(private readonly openPlatformService: OpenPlatformService) {}

  /** 可申请的授权范围与事件字典 */
  @Public()
  @Get('dictionary')
  dictionary() {
    return {
      scopes: OPEN_SCOPES,
      events: WEBHOOK_EVENTS,
    };
  }

  /** 签发访问令牌（外部系统调用，凭 appKey + appSecret） */
  @Public()
  @Post('token')
  async token(@Body() dto: IssueTokenDto) {
    return this.openPlatformService.issueToken(
      dto.appKey,
      dto.appSecret,
      dto.scopes,
    );
  }

  /** 刷新访问令牌 */
  @Public()
  @Post('token/refresh')
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.openPlatformService.refreshAccessToken(dto.refreshToken);
  }

  @RequirePermissions('openplatform:list')
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.openPlatformService.listApps(user.tenantId);
  }

  @RequirePermissions('openplatform:list')
  @Get(':id')
  async detail(@Param('id') id: string) {
    return this.openPlatformService.getApp(id);
  }

  @RequirePermissions('openplatform:manage')
  @Post()
  async create(@Body() dto: CreateOpenAppDto, @CurrentUser() user: AuthUser) {
    return this.openPlatformService.createApp({
      ...dto,
      tenantId: user.tenantId,
      ownerUserId: user.userId,
    });
  }

  @RequirePermissions('openplatform:manage')
  @Put(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateOpenAppDto) {
    return this.openPlatformService.updateApp(id, dto);
  }

  @RequirePermissions('openplatform:manage')
  @Post(':id/revoke')
  async revoke(@Param('id') id: string) {
    return this.openPlatformService.revokeApp(id);
  }
}

@Controller('webhook-subscriptions')
export class WebhookSubscriptionController {
  constructor(private readonly openPlatformService: OpenPlatformService) {}

  @RequirePermissions('openplatform:list')
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('appId') appId?: string,
  ) {
    return this.openPlatformService.listSubscriptions(user.tenantId, appId);
  }

  @RequirePermissions('openplatform:manage')
  @Post()
  async subscribe(
    @Body() dto: SubscribeWebhookDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.openPlatformService.subscribe({
      ...dto,
      tenantId: user.tenantId,
    });
  }

  @RequirePermissions('openplatform:manage')
  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.openPlatformService.removeSubscription(id, user.tenantId);
  }
}

@Controller('webhook-deliveries')
export class WebhookDeliveryController {
  constructor(private readonly openPlatformService: OpenPlatformService) {}

  @RequirePermissions('openplatform:list')
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('appId') appId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.openPlatformService.listDeliveries({
      tenantId: user.tenantId,
      appId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @RequirePermissions('openplatform:manage')
  @Post(':id/retry')
  async retry(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.openPlatformService.retryDelivery(id, user.tenantId);
  }
}

@Controller('open-api-logs')
export class OpenApiLogController {
  constructor(private readonly openPlatformService: OpenPlatformService) {}

  @RequirePermissions('openplatform:list')
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('appId') appId?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.openPlatformService.listCallLogs({
      tenantId: user.tenantId,
      appId,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }
}

@Controller('open-events')
export class OpenEventController {
  constructor(private readonly openPlatformService: OpenPlatformService) {}

  /**
   * 手动触发事件分发（联调与补偿用）。
   */
  @RequirePermissions('openplatform:manage')
  @Post('dispatch')
  async dispatch(
    @Body() dto: DispatchEventDto,
    @CurrentUser() user: AuthUser,
  ) {
    const count = await this.openPlatformService.dispatchEvent(
      user.tenantId,
      dto.eventType,
      dto.data ?? {},
    );
    return { dispatched: count };
  }
}
