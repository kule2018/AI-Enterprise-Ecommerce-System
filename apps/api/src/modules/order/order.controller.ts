import {
  Body,
  Controller,
  Get,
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
import { OrderService } from './order.service';
import { OrderType } from '../../common/constants/enums';

export class CreateOrderDto {
  items: Array<{ skuId: string; quantity: number }>;
  addressId?: string;
  orderType?: OrderType;
  couponId?: string;
  remark?: string;
  /** 幂等键：前端生成唯一值，重复提交返回同一订单 */
  idempotencyKey?: string;
  source?: string;
}

export class CancelOrderDto {
  reason?: string;
}

export class UpdateReceiverDto {
  /** 已有地址簿地址 id（优先） */
  addressId?: string;
  receiverName?: string;
  receiverPhone?: string;
  receiverAddress?: string;
}

@Controller('orders')
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Post()
  async create(
    @Body() dto: CreateOrderDto,
    @CurrentUser() user: AuthUser,
  ) {
    const idempotencyKey =
      dto.idempotencyKey ??
      `${user.userId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return this.orderService.createOrder({
      userId: user.userId,
      tenantId: user.tenantId,
      orgId: user.orgId,
      orderType: dto.orderType,
      items: dto.items,
      addressId: dto.addressId,
      couponId: dto.couponId,
      remark: dto.remark,
      source: dto.source,
      idempotencyKey,
    });
  }

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('keyword') keyword?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    // 数据权限由 dataScope 决定（ALL/TENANT/ORG/SELF），不再依赖 all=1 手工切换
    return this.orderService.listOrders({
      tenantId: user.tenantId,
      status,
      keyword,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
      scope: {
        userId: user.userId,
        tenantId: user.tenantId,
        orgId: user.orgId,
        dataScope: user.dataScope,
      },
    });
  }

  @Get(':id')
  async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.orderService.getOrder(id, user.userId);
  }

  @Get(':id/logs')
  async logs(@Param('id') id: string) {
    return this.orderService.listOrderLogs(id);
  }

  @Post(':id/cancel')
  async cancel(
    @Param('id') id: string,
    @Body() dto: CancelOrderDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orderService.cancelOrder(id, user.userId, dto.reason);
  }

  @Post(':id/receive')
  async receive(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.orderService.confirmReceipt(id, user.userId);
  }

  /** 修改收货信息（未发货订单） */
  @Post(':id/receiver')
  async updateReceiver(
    @Param('id') id: string,
    @Body() dto: UpdateReceiverDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orderService.updateReceiver(id, user.userId, dto);
  }

  @RequirePermissions('order:list')
  @Get('admin/pending-close')
  async pendingClose(@CurrentUser() user: AuthUser) {
    return this.orderService.listOrders({
      tenantId: user.tenantId,
      status: 'PENDING_PAYMENT',
      page: 1,
      pageSize: 100,
    });
  }
}
