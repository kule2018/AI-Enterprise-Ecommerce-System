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
import { InventoryService } from './inventory.service';

export class CreateWarehouseDto {
  name: string;
  code: string;
  province?: string;
  city?: string;
  district?: string;
  address?: string;
  deliveryHours?: number;
  deliveryCost?: number;
  priority?: number;
}

export class InitStockDto {
  skuId: string;
  warehouseId: string;
  quantity: number;
}

export class AdjustStockDto {
  skuId: string;
  warehouseId: string;
  quantity: number;
  remark?: string;
}

export class CreateStocktakeDto {
  warehouseId: string;
  scope?: { skuIds?: string[]; categoryId?: string };
  remark?: string;
}

export class SubmitStocktakeDto {
  items: Array<{ skuId: string; actualQty: number }>;
}

export class CreateTransferDto {
  fromWarehouseId: string;
  toWarehouseId: string;
  items: Array<{ skuId: string; quantity: number }>;
  remark?: string;
}

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @RequirePermissions('inventory:list')
  @Get('warehouses')
  async warehouses(@CurrentUser() user: AuthUser) {
    return this.inventoryService.listWarehouses(user.tenantId);
  }

  @RequirePermissions('inventory:create')
  @Post('warehouses')
  async createWarehouse(
    @Body() dto: CreateWarehouseDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.inventoryService.createWarehouse({ ...dto, tenantId: user.tenantId });
  }

  @RequirePermissions('inventory:list')
  @Get('stock/:skuId')
  async stock(@Param('skuId') skuId: string) {
    const available = await this.inventoryService.getAvailableStock(skuId);
    const details = await this.inventoryService.getStockDetail(skuId);
    return { skuId, available, details };
  }

  @RequirePermissions('inventory:adjust')
  @Post('stock')
  async initStock(@Body() dto: InitStockDto, @CurrentUser() user: AuthUser) {
    return this.inventoryService.initStock(
      user.tenantId,
      dto.skuId,
      dto.warehouseId,
      dto.quantity,
    );
  }

  @RequirePermissions('inventory:adjust')
  @Post('stock/adjust')
  async adjust(@Body() dto: AdjustStockDto, @CurrentUser() user: AuthUser) {
    return this.inventoryService.adjustStock(
      dto.skuId,
      dto.warehouseId,
      dto.quantity,
      user.userId,
      dto.remark,
    );
  }

  @RequirePermissions('inventory:list')
  @Get('changes')
  async changes(
    @CurrentUser() user: AuthUser,
    @Query('skuId') skuId?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.inventoryService.listStockChanges({
      tenantId: user.tenantId,
      skuId,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  // ------------------------------------------------------------ 盘点

  @RequirePermissions('inventory:list')
  @Get('stocktakes')
  async stocktakes(
    @CurrentUser() user: AuthUser,
    @Query('warehouseId') warehouseId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.inventoryService.listStocktakes({
      tenantId: user.tenantId,
      warehouseId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @RequirePermissions('inventory:adjust')
  @Post('stocktakes')
  async createStocktake(
    @Body() dto: CreateStocktakeDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.inventoryService.createStocktake({
      tenantId: user.tenantId,
      warehouseId: dto.warehouseId,
      scope: dto.scope,
      operatorId: user.userId,
      remark: dto.remark,
    });
  }

  @RequirePermissions('inventory:adjust')
  @Post('stocktakes/:id/submit')
  async submitStocktake(
    @Param('id') id: string,
    @Body() dto: SubmitStocktakeDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.inventoryService.submitStocktake(id, user.userId, dto.items);
  }

  @RequirePermissions('inventory:adjust')
  @Post('stocktakes/:id/approve')
  async approveStocktake(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: { remark?: string },
  ) {
    return this.inventoryService.approveStocktake(
      id,
      user.userId,
      body?.remark,
    );
  }

  // ------------------------------------------------------------ 调拨

  @RequirePermissions('inventory:list')
  @Get('transfers')
  async transfers(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.inventoryService.listTransfers({
      tenantId: user.tenantId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @RequirePermissions('inventory:adjust')
  @Post('transfers')
  async createTransfer(
    @Body() dto: CreateTransferDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.inventoryService.createTransfer({
      tenantId: user.tenantId,
      fromWarehouseId: dto.fromWarehouseId,
      toWarehouseId: dto.toWarehouseId,
      items: dto.items,
      operatorId: user.userId,
      remark: dto.remark,
    });
  }

  @RequirePermissions('inventory:adjust')
  @Post('transfers/:id/dispatch')
  async dispatchTransfer(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.inventoryService.dispatchTransfer(id, user.userId);
  }

  @RequirePermissions('inventory:adjust')
  @Post('transfers/:id/receive')
  async receiveTransfer(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.inventoryService.receiveTransfer(id, user.userId);
  }

  @RequirePermissions('inventory:adjust')
  @Post('transfers/:id/cancel')
  async cancelTransfer(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: { remark?: string },
  ) {
    return this.inventoryService.cancelTransfer(
      id,
      user.userId,
      body?.remark,
    );
  }
}
