import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { CurrencyService } from './currency.service';

export class UpsertRateDto {
  baseCurrency: string;
  quoteCurrency: string;
  rate: string;
  effectiveAt?: string;
  source?: string;
}

export class ConvertCurrencyDto {
  amount: number;
  from: string;
  to: string;
  at?: string;
}

export class UpsertTaxRuleDto {
  taxType: string;
  regions?: string[];
  thresholdAmount?: number;
  rate?: number;
  fixedAmount?: number;
  currency?: string;
}

@Controller('currencies')
export class CurrencyController {
  constructor(private readonly currencyService: CurrencyService) {}

  /** 币种字典（最小单位位数） */
  @Get()
  list() {
    return this.currencyService.listCurrencies();
  }

  /** 汇率列表 */
  @RequirePermissions('currency:list')
  @Get('rates')
  async rates(
    @CurrentUser() user: AuthUser,
    @Query('baseCurrency') baseCurrency?: string,
    @Query('quoteCurrency') quoteCurrency?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.currencyService.listRates({
      tenantId: user.tenantId,
      baseCurrency,
      quoteCurrency,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 维护汇率 */
  @RequirePermissions('currency:manage')
  @Post('rates')
  async upsertRate(@Body() dto: UpsertRateDto, @CurrentUser() user: AuthUser) {
    return this.currencyService.upsertRate({
      ...dto,
      tenantId: user.tenantId,
      effectiveAt: dto.effectiveAt ? new Date(dto.effectiveAt) : undefined,
    });
  }

  /** 金额换算（返回汇率快照） */
  @Post('convert')
  async convert(@Body() dto: ConvertCurrencyDto, @CurrentUser() user: AuthUser) {
    return this.currencyService.convert({
      tenantId: user.tenantId,
      amount: dto.amount,
      from: dto.from,
      to: dto.to,
      at: dto.at ? new Date(dto.at) : undefined,
    });
  }

  /** 跨境税费规则 */
  @RequirePermissions('currency:list')
  @Get('tax-rules')
  async taxRules(@CurrentUser() user: AuthUser) {
    return this.currencyService.listTaxRules(user.tenantId);
  }

  /** 维护税费规则 */
  @RequirePermissions('currency:manage')
  @Post('tax-rules')
  async upsertTaxRule(
    @Body() dto: UpsertTaxRuleDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.currencyService.upsertTaxRule({
      ...dto,
      tenantId: user.tenantId,
    });
  }

  /** 跨境税费试算 */
  @Post('tax/calculate')
  async calculateTax(
    @Body() body: { amount: number; region: string; currency?: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.currencyService.calculateTax({
      tenantId: user.tenantId,
      amount: body.amount,
      region: body.region,
      currency: body.currency,
    });
  }
}
