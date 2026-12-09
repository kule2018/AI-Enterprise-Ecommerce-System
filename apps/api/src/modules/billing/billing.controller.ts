import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { BillingService } from './billing.service';

export class ReconcileDto {
  periodStart: string;
  periodEnd: string;
}

export class CreateSettlementDto {
  merchantId?: string;
  periodStart: string;
  periodEnd: string;
}

@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @RequirePermissions('billing:reconcile')
  @Post('reconciliations')
  async reconcile(@Body() dto: ReconcileDto, @CurrentUser() user: AuthUser) {
    return this.billingService.reconcile({
      tenantId: user.tenantId,
      periodStart: new Date(dto.periodStart),
      periodEnd: new Date(dto.periodEnd),
    });
  }

  @RequirePermissions('billing:list')
  @Get('reconciliations')
  async reconciliations(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.billingService.listReconciliations({
      tenantId: user.tenantId,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @RequirePermissions('settlement:create')
  @Post('settlements')
  async createSettlement(
    @Body() dto: CreateSettlementDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.billingService.createSettlement({
      tenantId: user.tenantId,
      merchantId: dto.merchantId,
      periodStart: new Date(dto.periodStart),
      periodEnd: new Date(dto.periodEnd),
    });
  }

  @RequirePermissions('settlement:list')
  @Get('settlements')
  async settlements(
    @CurrentUser() user: AuthUser,
    @Query('merchantId') merchantId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.billingService.listSettlements({
      tenantId: user.tenantId,
      merchantId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @RequirePermissions('settlement:confirm')
  @Post('settlements/:id/confirm')
  async confirm(@Param('id') id: string) {
    return this.billingService.confirmSettlement(id);
  }

  @RequirePermissions('settlement:pay')
  @Post('settlements/:id/pay')
  async pay(@Param('id') id: string) {
    return this.billingService.paySettlement(id);
  }

  /** 差异自动修复 */
  @RequirePermissions('billing:reconcile')
  @Post('reconciliations/:id/auto-fix')
  async autoFix(@Param('id') id: string) {
    return this.billingService.autoFixReconciliation(id);
  }
}
