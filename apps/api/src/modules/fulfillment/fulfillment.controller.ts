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
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { FulfillmentService } from './fulfillment.service';

export class ShipDto {
  warehouseId?: string;
  logisticsCode?: string;
  logisticsName?: string;
  trackingNo?: string;
}

export class TrackDto {
  context: string;
  location?: string;
  occurredAt?: string;
}

@Controller('fulfillment')
export class FulfillmentController {
  constructor(private readonly fulfillmentService: FulfillmentService) {}

  @RequirePermissions('fulfillment:list')
  @Get('shipments')
  async list(
    @CurrentUser() user: AuthUser,
    @Query('orderId') orderId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.fulfillmentService.listShipments({
      tenantId: user.tenantId,
      orderId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @Get('shipments/by-order/:orderId')
  async byOrder(@Param('orderId') orderId: string) {
    const shipment = await this.fulfillmentService.getShipmentByOrder(orderId);
    if (!shipment) return null;
    const tracks = await this.fulfillmentService.listTracks(shipment.id);
    return { ...shipment, tracks };
  }

  @RequirePermissions('fulfillment:ship')
  @Post('orders/:orderId/ship')
  async ship(
    @Param('orderId') orderId: string,
    @Body() dto: ShipDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.fulfillmentService.ship(orderId, {
      ...dto,
      operatorId: user.userId,
    });
  }

  @RequirePermissions('fulfillment:ship')
  @Post('shipments/:id/track')
  async addTrack(
    @Param('id') id: string,
    @Body() dto: TrackDto,
  ) {
    return this.fulfillmentService.addTrack(
      id,
      dto.context,
      dto.location,
      dto.occurredAt ? new Date(dto.occurredAt) : undefined,
    );
  }

  @RequirePermissions('fulfillment:ship')
  @Post('shipments/:id/sign')
  async sign(@Param('id') id: string) {
    return this.fulfillmentService.sign(id);
  }

  @RequirePermissions('fulfillment:monitor')
  @Get('overdue')
  async overdue(@CurrentUser() user: AuthUser) {
    return this.fulfillmentService.listOverdueShipments(user.tenantId);
  }

  @RequirePermissions('fulfillment:route')
  @Get('route/:orderId')
  async route(@Param('orderId') orderId: string) {
    return this.fulfillmentService.route(orderId);
  }

  /**
   * 订单拆分为多个发货单（按商家 + 仓库维度）。
   * 幂等：重复调用返回已有发货单。
   */
  @RequirePermissions('fulfillment:ship')
  @Post('orders/:orderId/split')
  async split(
    @Param('orderId') orderId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const shipments = await this.fulfillmentService.splitOrder(orderId, {
      operatorId: user.userId,
    });
    return { count: shipments.length, shipments };
  }

  /**
   * 按发货单发货：仅该发货单覆盖的商品发货，全部发货单发完订单才置为已发货。
   */
  @RequirePermissions('fulfillment:ship')
  @Post('shipments/:id/ship')
  async shipByShipment(
    @Param('id') id: string,
    @Body() dto: ShipDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.fulfillmentService.shipByShipment(id, {
      ...dto,
      operatorId: user.userId,
    });
  }
}
