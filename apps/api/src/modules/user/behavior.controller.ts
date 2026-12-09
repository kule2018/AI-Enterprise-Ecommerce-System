import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { BehaviorService, TrackEventDto } from './behavior.service';

/** 行为事件采集控制器（文档 23.3） */
@Controller('behavior/events')
export class BehaviorController {
  constructor(private readonly behaviorService: BehaviorService) {}

  /** 单条上报 */
  @RequirePermissions('behavior:track')
  @Post()
  async track(@CurrentUser() user: AuthUser, @Body() dto: TrackEventDto) {
    await this.behaviorService.track({ ...dto, tenantId: user.tenantId, userId: user.userId });
    return { accepted: 1 };
  }

  /** 批量上报 */
  @RequirePermissions('behavior:track')
  @Post('batch')
  async trackBatch(
    @CurrentUser() user: AuthUser,
    @Body() body: { events: TrackEventDto[] },
  ) {
    return this.behaviorService.trackBatch({
      tenantId: user.tenantId,
      userId: user.userId,
      events: body.events ?? [],
    });
  }

  /** 最近行为（实时特征） */
  @RequirePermissions('behavior:list')
  @Get('recent')
  async recent(
    @CurrentUser() user: AuthUser,
    @Query('userId') userId?: string,
    @Query('limit') limit?: number,
  ) {
    return this.behaviorService.getUserRecentEvents(
      user.tenantId,
      userId || user.userId,
      limit ? Number(limit) : 20,
    );
  }

  /** 事件统计 */
  @RequirePermissions('behavior:list')
  @Get('stats')
  async stats(
    @CurrentUser() user: AuthUser,
    @Query('eventType') eventType?: string,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    return this.behaviorService.getEventStats(
      user.tenantId,
      eventType,
      since ? new Date(since) : undefined,
      until ? new Date(until) : undefined,
    );
  }
}
