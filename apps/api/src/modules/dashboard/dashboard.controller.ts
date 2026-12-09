import { Controller, Get, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @RequirePermissions('dashboard:view')
  @Get('overview')
  async overview(
    @CurrentUser() user: AuthUser,
    @Query('days') days?: number,
  ) {
    return this.dashboardService.overview(
      user.tenantId,
      Number(days) || 7,
    );
  }
}
