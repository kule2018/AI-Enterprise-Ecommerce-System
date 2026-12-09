import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { PromotionService } from './promotion.service';

export class CreateCouponDto {
  name: string;
  type: string;
  amount?: number;
  discountRate?: number;
  thresholdAmount?: number;
  totalQuantity: number;
  startAt?: string;
  endAt?: string;
  categoryIds?: string[];
}

export class CreatePromotionDto {
  name: string;
  type: string;
  thresholdAmount?: number;
  reductionAmount?: number;
  discountRate?: number;
  startAt?: string;
  endAt?: string;
  /** 规则 JSON：会员价 {"minLevel":2}；批量折扣 {"tiers":[{"minQuantity":5,"discountRate":90}]} */
  rules?: any;
  /** 适用范围 JSON：{"categoryIds":[],"merchantIds":[]} */
  scope?: any;
}

export class CreateStackRuleDto {
  name: string;
  policy: string;
  groupTypes: string[];
  groupName?: string;
  priority?: number;
}

@Controller('promotions')
export class PromotionController {
  constructor(private readonly promotionService: PromotionService) {}

  @RequirePermissions('promotion:list')
  @Get('coupons')
  async coupons(@CurrentUser() user: AuthUser) {
    return this.promotionService.listCoupons(user.tenantId);
  }

  @RequirePermissions('promotion:create')
  @Post('coupons')
  async createCoupon(
    @Body() dto: CreateCouponDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.promotionService.createCoupon({
      ...dto,
      tenantId: user.tenantId,
      startAt: dto.startAt ? new Date(dto.startAt) : undefined,
      endAt: dto.endAt ? new Date(dto.endAt) : undefined,
    });
  }

  @Post('coupons/:id/claim')
  async claim(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.promotionService.claimCoupon(user.tenantId, user.userId, id);
  }

  @Get('my-coupons')
  async myCoupons(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
  ) {
    return this.promotionService.listUserCoupons(
      user.tenantId,
      user.userId,
      status,
    );
  }

  @RequirePermissions('promotion:list')
  @Get('activities')
  async activities(@CurrentUser() user: AuthUser) {
    return this.promotionService.listPromotions(user.tenantId);
  }

  @RequirePermissions('promotion:create')
  @Post('activities')
  async createActivity(
    @Body() dto: CreatePromotionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.promotionService.createPromotion({
      ...dto,
      tenantId: user.tenantId,
      startAt: dto.startAt ? new Date(dto.startAt) : undefined,
      endAt: dto.endAt ? new Date(dto.endAt) : undefined,
    });
  }

  // ------------------------------------------------------------ 叠加规则

  @RequirePermissions('promotion:list')
  @Get('stack-rules')
  async stackRules(@CurrentUser() user: AuthUser) {
    return this.promotionService.listStackRules(user.tenantId);
  }

  @RequirePermissions('promotion:create')
  @Post('stack-rules')
  async createStackRule(
    @Body() dto: CreateStackRuleDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.promotionService.createStackRule({
      ...dto,
      tenantId: user.tenantId,
      policy: dto.policy as any,
    });
  }

  @RequirePermissions('promotion:create')
  @Put('stack-rules/:id')
  async updateStackRule(
    @Param('id') id: string,
    @Body() dto: Partial<CreateStackRuleDto>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.promotionService.updateStackRule(id, dto as any);
  }
}
