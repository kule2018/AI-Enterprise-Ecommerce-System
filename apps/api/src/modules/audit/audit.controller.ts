import { Controller, Get, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { AuditService } from './audit.service';

@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @RequirePermissions('audit:list')
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('module') module?: string,
    @Query('action') action?: string,
    @Query('traceId') traceId?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.auditService.list({
      tenantId: user.tenantId,
      module,
      action,
      traceId,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }
}
