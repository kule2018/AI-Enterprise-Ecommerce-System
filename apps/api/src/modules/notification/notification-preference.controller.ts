import { Body, Controller, Get, Put } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { NotificationService } from './notification.service';

/** 通知订阅偏好控制器（文档 22.5） */
@Controller('notifications/preferences')
export class NotificationPreferenceController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.notificationService.getPreferences(user.tenantId, user.userId);
  }

  @Get('templates')
  templates() {
    return this.notificationService.listTemplates();
  }

  /** 更新偏好：交易类通知后端强制拒绝退订 */
  @Put()
  async update(
    @CurrentUser() user: AuthUser,
    @Body() body: { templateCode: string; channel?: string; subscribed: boolean },
  ) {
    return this.notificationService.updatePreference({
      tenantId: user.tenantId,
      userId: user.userId,
      templateCode: body.templateCode,
      channel: body.channel ?? 'INAPP',
      subscribed: body.subscribed,
    });
  }
}
