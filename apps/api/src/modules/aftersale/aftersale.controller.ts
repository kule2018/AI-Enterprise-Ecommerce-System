import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { AfterSaleService } from './aftersale.service';
import { AfterSaleType } from '../../common/constants/enums';

export class ApplyAfterSaleDto {
  orderId: string;
  orderItemId: string;
  type?: AfterSaleType;
  quantity: number;
  reason?: string;
  evidence?: any;
}

export class AuditAfterSaleDto {
  approved: boolean;
  remark?: string;
}

export class SubmitReturnTrackingDto {
  trackingNo: string;
  logisticsName?: string;
}

export class ReceiveReturnDto {
  receivedQty: number;
  remark?: string;
}

export class InspectReturnDto {
  qualifiedQty: number;
  remark?: string;
  detail?: any[];
}

@Controller('aftersales')
export class AfterSaleController {
  constructor(private readonly afterSaleService: AfterSaleService) {}

  @Post()
  async apply(@Body() dto: ApplyAfterSaleDto, @CurrentUser() user: AuthUser) {
    return this.afterSaleService.apply({
      ...dto,
      userId: user.userId,
    });
  }

  @RequirePermissions('aftersale:audit')
  @Post(':id/audit')
  async audit(
    @Param('id') id: string,
    @Body() dto: AuditAfterSaleDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.afterSaleService.audit(
      id,
      user.userId,
      dto.approved,
      dto.remark,
    );
  }

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.afterSaleService.list({
      tenantId: user.tenantId,
      status,
      type,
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

  /** 买家端：我的售后详情 */
  @Get('mine/:id')
  async mineDetail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.afterSaleService.detail(id, user.userId);
  }

  /** 买家端：撤销售后申请 */
  @Post('mine/:id/cancel')
  async mineCancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.afterSaleService.cancel(id, user.userId);
  }

  /** 买家端：填写回寄物流信息（退货退款 / 换货） */
  @Post('mine/:id/return-tracking')
  async mineSubmitReturnTracking(
    @Param('id') id: string,
    @Body() dto: SubmitReturnTrackingDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.afterSaleService.submitReturnTracking(id, user.userId, dto);
  }

  /** 仓库：退货入库单列表 */
  @RequirePermissions('aftersale:audit')
  @Get('return-receipts')
  async listReturnReceipts(
    @CurrentUser() user: AuthUser,
    @Query('afterSaleId') afterSaleId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.afterSaleService.listReturnReceipts({
      tenantId: user.tenantId,
      afterSaleId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 仓库：退货收货登记 */
  @RequirePermissions('aftersale:audit')
  @Post('return-receipts/:id/receive')
  async receiveReturn(
    @Param('id') id: string,
    @Body() dto: ReceiveReturnDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.afterSaleService.receiveReturn(
      id,
      user.userId,
      dto.receivedQty,
      dto.remark,
    );
  }

  /** 仓库：退货质检 */
  @RequirePermissions('aftersale:audit')
  @Post('return-receipts/:id/inspect')
  async inspectReturn(
    @Param('id') id: string,
    @Body() dto: InspectReturnDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.afterSaleService.inspectReturn(id, user.userId, dto);
  }
}
