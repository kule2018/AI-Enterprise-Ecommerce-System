import { Body, Controller, Get, Param, Post, Put, Query, BadRequestException } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { MerchantService } from './merchant.service';
import { FulfillmentService } from '../fulfillment/fulfillment.service';

export class ApplyMerchantDto {
  name: string;
  code?: string;
  contactName?: string;
  contactPhone?: string;
  qualifications?: any;
}

export class AuditMerchantDto {
  approved: boolean;
  remark?: string;
}

export class ChangeProductStatusDto {
  status: string;
}

export class MerchantShipDto {
  warehouseId?: string;
  logisticsCode?: string;
  logisticsName?: string;
  trackingNo?: string;
}

@Controller('merchants')
export class MerchantController {
  constructor(
    private readonly merchantService: MerchantService,
    private readonly fulfillmentService: FulfillmentService,
  ) {}

  /** 解析当前用户的商家 id（商家本人）或指定的商家 id（平台管理员） */
  private async resolveMerchantId(
    user: AuthUser,
    merchantId?: string,
  ): Promise<string | null> {
    if (merchantId) return merchantId;
    const merchant = await this.merchantService.getMerchantByUser(user.userId);
    return merchant?.id ?? null;
  }

  /** 入驻申请 */
  @Post('apply')
  async apply(@Body() dto: ApplyMerchantDto, @CurrentUser() user: AuthUser) {
    return this.merchantService.apply({
      tenantId: user.tenantId,
      userId: user.userId,
      ...dto,
    });
  }

  /** 当前用户的商家信息 */
  @Get('mine')
  async mine(@CurrentUser() user: AuthUser) {
    return this.merchantService.getMerchantByUser(user.userId);
  }

  @RequirePermissions('merchant:list')
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('auditStatus') auditStatus?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.merchantService.listMerchants({
      tenantId: user.tenantId,
      auditStatus,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @RequirePermissions('merchant:audit')
  @Post(':id/audit')
  async audit(
    @Param('id') id: string,
    @Body() dto: AuditMerchantDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.merchantService.audit(
      id,
      user.userId,
      dto.approved,
      dto.remark,
    );
  }

  /** 供应商工作台 */
  @Get('workbench')
  async workbench(
    @CurrentUser() user: AuthUser,
    @Query('merchantId') merchantId?: string,
    @Query('days') days?: number,
  ) {
    let mid = merchantId;
    if (!mid) {
      const merchant = await this.merchantService.getMerchantByUser(user.userId);
      mid = merchant?.id;
    }
    if (!mid) {
      return {
        metrics: {
          productCount: 0,
          onSaleCount: 0,
          orderCount: 0,
          pendingOrderCount: 0,
          gmv: 0,
          avgOrderValue: 0,
        },
        recentOrders: [],
        settlements: [],
        afterSales: [],
      };
    }
    return this.merchantService.workbench({
      tenantId: user.tenantId,
      merchantId: mid,
      days: Number(days) || 30,
    });
  }

  /** 商家订单列表 */
  @Get('orders')
  async orders(
    @CurrentUser() user: AuthUser,
    @Query('merchantId') merchantId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    let mid = merchantId;
    if (!mid) {
      const merchant = await this.merchantService.getMerchantByUser(user.userId);
      mid = merchant?.id;
    }
    if (!mid) return { list: [], total: 0 };
    return this.merchantService.listMerchantOrders({
      tenantId: user.tenantId,
      merchantId: mid,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 商家商品列表 */
  @RequirePermissions('merchant:product')
  @Get('products')
  async products(
    @CurrentUser() user: AuthUser,
    @Query('merchantId') merchantId?: string,
    @Query('keyword') keyword?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    const mid = await this.resolveMerchantId(user, merchantId);
    if (!mid) return { list: [], total: 0 };
    return this.merchantService.listMerchantProducts({
      tenantId: user.tenantId,
      merchantId: mid,
      keyword,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 商家商品上下架 */
  @RequirePermissions('merchant:product')
  @Put('products/:id/status')
  async changeProductStatus(
    @Param('id') id: string,
    @Body() dto: ChangeProductStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    const mid = await this.resolveMerchantId(user);
    if (!mid) throw new BadRequestException('当前账号未入驻商家');
    return this.merchantService.changeProductStatus(
      user.tenantId,
      mid,
      id,
      dto.status,
    );
  }

  /** 商家待发货订单 */
  @RequirePermissions('merchant:fulfillment')
  @Get('shippable')
  async shippable(
    @CurrentUser() user: AuthUser,
    @Query('merchantId') merchantId?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    const mid = await this.resolveMerchantId(user, merchantId);
    if (!mid) return { list: [], total: 0 };
    return this.merchantService.listMerchantShippableOrders({
      tenantId: user.tenantId,
      merchantId: mid,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 商家发货 */
  @RequirePermissions('merchant:fulfillment')
  @Post('orders/:id/ship')
  async ship(
    @Param('id') id: string,
    @Body() dto: MerchantShipDto,
    @CurrentUser() user: AuthUser,
  ) {
    const mid = await this.resolveMerchantId(user);
    if (!mid) throw new BadRequestException('当前账号未入驻商家');
    return this.fulfillmentService.shipByMerchant(id, mid, {
      warehouseId: dto.warehouseId,
      logisticsCode: dto.logisticsCode,
      logisticsName: dto.logisticsName,
      trackingNo: dto.trackingNo,
      operatorId: user.userId,
    });
  }
}
