import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { NotificationService } from './notification.service';

export class CreateTicketDto {
  title: string;
  content?: string;
  type?: string;
  priority?: string;
  bizType?: string;
  bizId?: string;
}

export class HandleTicketDto {
  status?: string;
  content?: string;
  resolution?: string;
}

@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  /** 收件箱 */
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.notificationService.listNotifications({
      tenantId: user.tenantId,
      recipientId: user.userId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 未读数量 */
  @Get('unread-count')
  async unreadCount(@CurrentUser() user: AuthUser) {
    return {
      count: await this.notificationService.countUnread(
        user.tenantId,
        user.userId,
      ),
    };
  }

  /** 运营：租户级通知记录（不受接收人限制） */
  @RequirePermissions('notify:list')
  @Get('admin')
  async adminList(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('templateCode') templateCode?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.notificationService.listTenantNotifications({
      tenantId: user.tenantId,
      status,
      templateCode,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 标记已读 */
  @Post(':id/read')
  async markRead(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.notificationService.markRead(id, user.userId);
  }
}

@Controller('tickets')
export class TicketController {
  constructor(private readonly notificationService: NotificationService) {}

  /** 提交工单 */
  @Post()
  async create(
    @Body() dto: CreateTicketDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.notificationService.createTicket({
      ...dto,
      tenantId: user.tenantId,
      submitterId: user.userId,
    });
  }

  /** 工单列表 */
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.notificationService.listTickets({
      tenantId: user.tenantId,
      status,
      type,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 用户提交工单列表 */
  @Get('mine')
  async mine(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.notificationService.listTickets({
      tenantId: user.tenantId,
      status,
      submitterId: user.userId,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 运营：受理与处理工单 */
  @RequirePermissions('ticket:handle')
  @Post(':id/handle')
  async handle(
    @Param('id') id: string,
    @Body() dto: HandleTicketDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.notificationService.handleTicket(id, {
      ...dto,
      operatorId: user.userId,
      operatorType: 'OPERATOR',
    });
  }

  /** 运营：超时未响应工单 */
  @RequirePermissions('ticket:handle')
  @Get('overdue')
  async overdue(@CurrentUser() user: AuthUser) {
    return this.notificationService.listOverdueTickets(user.tenantId);
  }
}
