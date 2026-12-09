import { Controller, Get, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { InventoryWarningService } from './inventory-warning.service';

/** 库存预警控制器（文档 19.3） */
@Controller('inventory/warnings')
export class InventoryWarningController {
  constructor(private readonly warningService: InventoryWarningService) {}

  @RequirePermissions('inventory:list')
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('level') level?: 'WARN' | 'CRITICAL',
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.warningService.listWarnings({
      tenantId: user.tenantId,
      level,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @RequirePermissions('inventory:list')
  @Get('summary')
  async summary(@CurrentUser() user: AuthUser) {
    return this.warningService.getWarningSummary(user.tenantId);
  }

  @RequirePermissions('inventory:manage')
  @Get('replenishment')
  async replenishment(
    @CurrentUser() user: AuthUser,
    @Query('skuId') skuId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('lookbackDays') lookbackDays?: number,
  ) {
    return this.warningService.suggestReplenishment({
      tenantId: user.tenantId,
      skuId,
      warehouseId,
      lookbackDays: lookbackDays ? Number(lookbackDays) : undefined,
    });
  }
}
