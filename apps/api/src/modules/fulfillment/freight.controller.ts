import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { FreightService } from './freight.service';

export class CreateFreightTemplateDto {
  name: string;
  merchantId?: string;
  chargeType?: string;
  firstUnit?: number;
  firstFee?: number;
  additionalUnit?: number;
  additionalFee?: number;
  freeShippingThreshold?: number;
  remoteAreaSurcharge?: number;
  remoteAreas?: string[];
  isDefault?: boolean;
}

export class CalculateFreightDto {
  items: Array<{
    skuId: string;
    merchantId?: string;
    weight?: number;
    quantity: number;
    subtotal?: number;
  }>;
  province?: string;
}

@Controller('freight-templates')
export class FreightController {
  constructor(private readonly freightService: FreightService) {}

  /** 模板列表 */
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('merchantId') merchantId?: string,
  ) {
    return this.freightService.listTemplates({
      tenantId: user.tenantId,
      merchantId,
    });
  }

  /** 创建模板 */
  @RequirePermissions('freight:manage')
  @Post()
  async create(
    @Body() dto: CreateFreightTemplateDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.freightService.createTemplate({
      ...dto,
      tenantId: user.tenantId,
    });
  }

  /** 更新模板 */
  @RequirePermissions('freight:manage')
  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: Partial<CreateFreightTemplateDto>,
  ) {
    return this.freightService.updateTemplate(id, dto);
  }

  /**
   * 运费试算（结算页调用）：返回运费与计费明细。
   */
  @Post('calculate')
  async calculate(
    @Body() dto: CalculateFreightDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.freightService.calculate({
      tenantId: user.tenantId,
      province: dto.province,
      items: dto.items ?? [],
    });
    return {
      freightAmount: result.freightAmount / 100,
      freeShipping: result.freeShipping,
      templateName: result.templateName,
      details: result.details.map((d) => ({
        ...d,
        freight: d.freight / 100,
      })),
    };
  }
}
