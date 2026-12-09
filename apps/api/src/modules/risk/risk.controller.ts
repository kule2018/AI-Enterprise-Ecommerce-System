import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { RiskService } from './risk.service';

export class AddBlacklistDto {
  type: string;
  value: string;
  reason?: string;
  expireAt?: string;
}

export class CreateRuleDto {
  name: string;
  type: string;
  config?: any;
  action?: string;
  weight?: number;
}

export class UpdateRuleDto {
  name?: string;
  action?: string;
  weight?: number;
  status?: string;
}

export class EvaluateDto {
  userId: string;
  orderId?: string;
  amount: number;
  ip?: string;
  phone?: string;
}

@Controller('risk')
export class RiskController {
  constructor(private readonly riskService: RiskService) {}

  // ------------------------------------------------------------ 黑名单

  @RequirePermissions('risk:list')
  @Get('blacklist')
  async blacklist(
    @CurrentUser() user: AuthUser,
    @Query('type') type?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.riskService.listBlacklist({
      tenantId: user.tenantId,
      type,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @RequirePermissions('risk:create')
  @Post('blacklist')
  async addBlacklist(
    @Body() dto: AddBlacklistDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.riskService.addBlacklist({
      tenantId: user.tenantId,
      type: dto.type,
      value: dto.value,
      reason: dto.reason,
      expireAt: dto.expireAt ? new Date(dto.expireAt) : undefined,
    });
  }

  @RequirePermissions('risk:remove')
  @Delete('blacklist/:id')
  async removeBlacklist(@Param('id') id: string) {
    await this.riskService.removeBlacklist(id);
    return { success: true };
  }

  // -------------------------------------------------------------- 规则

  @RequirePermissions('risk:list')
  @Get('rules')
  async rules(@CurrentUser() user: AuthUser) {
    return this.riskService.listRules(user.tenantId);
  }

  @RequirePermissions('risk:create')
  @Post('rules')
  async createRule(@Body() dto: CreateRuleDto, @CurrentUser() user: AuthUser) {
    return this.riskService.createRule({
      tenantId: user.tenantId,
      ...dto,
    });
  }

  @RequirePermissions('risk:update')
  @Put('rules/:id')
  async updateRule(@Param('id') id: string, @Body() dto: UpdateRuleDto) {
    return this.riskService.updateRule(id, dto);
  }

  // ------------------------------------------------------------ 风控评估

  @RequirePermissions('risk:evaluate')
  @Post('evaluate')
  async evaluate(@Body() dto: EvaluateDto, @CurrentUser() user: AuthUser) {
    const result = await this.riskService.evaluate({
      tenantId: user.tenantId,
      userId: dto.userId,
      orderId: dto.orderId,
      amount: dto.amount,
      ip: dto.ip,
      phone: dto.phone,
    });
    await this.riskService.record({
      tenantId: user.tenantId,
      userId: dto.userId,
      orderId: dto.orderId,
      riskType: result.riskType,
      riskScore: result.riskScore,
      hitRules: result.hitRules,
      decision: result.decision,
    });
    return result;
  }

  @RequirePermissions('risk:list')
  @Get('records')
  async records(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.riskService.listRecords({
      tenantId: user.tenantId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @RequirePermissions('risk:audit')
  @Post('records/:id/audit')
  async audit(
    @Param('id') id: string,
    @Body() dto: { approved: boolean },
    @CurrentUser() user: AuthUser,
  ) {
    return this.riskService.auditRecord(id, user.userId, dto.approved);
  }
}
