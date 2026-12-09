import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FreightTemplate } from '../../database/entities/catalog.freight-template.entity';
import { mulMoney, addMoney } from '../../common/utils/money';

export interface FreightCalcItem {
  skuId: string;
  merchantId?: string | null;
  /** 单件重量（用于按重量计费） */
  weight?: number;
  quantity: number;
  /** 行实付小计（分），用于包邮门槛判定 */
  subtotal?: number;
}

export interface FreightCalcContext {
  tenantId: string;
  items: FreightCalcItem[];
  /** 收货省份，用于偏远地区判定 */
  province?: string | null;
}

export interface FreightResult {
  /** 运费合计（分） */
  freightAmount: number;
  /** 使用的模板 id */
  templateId: string | null;
  /** 使用的模板名 */
  templateName: string | null;
  /** 是否命中包邮 */
  freeShipping: boolean;
  /** 计费明细（可解释） */
  details: Array<{
    merchantId: string | null;
    templateId: string | null;
    templateName: string | null;
    chargeType: string;
    /** 计费数量（件或重量） */
    chargeUnits: number;
    /** 该分组运费（分） */
    freight: number;
    freeShipping: boolean;
  }>;
}

/**
 * 运费服务（文档 20.1 / 20.2）。
 *
 * 运费按订单级计算，落在订单 freightAmount，不摊入商品行金额。
 * 多商家订单按商家分组分别套用模板后求和。
 */
@Injectable()
export class FreightService {
  private readonly logger = new Logger(FreightService.name);

  constructor(
    @InjectRepository(FreightTemplate)
    private readonly templateRepo: Repository<FreightTemplate>,
  ) {}

  /**
   * 计算运费。
   */
  async calculate(ctx: FreightCalcContext): Promise<FreightResult> {
    const items = ctx.items ?? [];
    if (!items.length) {
      return {
        freightAmount: 0,
        templateId: null,
        templateName: null,
        freeShipping: true,
        details: [],
      };
    }

    // 按商家分组：商家自有模板优先，无商家归属用平台默认模板
    const groups = new Map<string, FreightCalcItem[]>();
    for (const item of items) {
      const key = item.merchantId ?? '__PLATFORM__';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }

    const details: FreightResult['details'] = [];
    let freightAmount = 0;
    let allFree = true;

    for (const [merchantKey, groupItems] of groups) {
      const isPlatform = merchantKey === '__PLATFORM__';
      const template = await this.resolveTemplate(
        ctx.tenantId,
        isPlatform ? null : merchantKey,
      );

      const groupSubtotal = groupItems.reduce(
        (sum, i) => addMoney(sum, i.subtotal ?? 0),
        0,
      );
      const groupQuantity = groupItems.reduce((sum, i) => sum + i.quantity, 0);
      const groupWeight = groupItems.reduce(
        (sum, i) => sum + (i.weight ?? 0) * i.quantity,
        0,
      );

      const chargeUnits =
        template?.chargeType === 'BY_WEIGHT'
          ? Math.ceil(groupWeight)
          : groupQuantity;

      // 包邮判定
      const threshold = Number(template?.freeShippingThreshold ?? 0);
      const freeShipping =
        threshold > 0 && groupSubtotal >= threshold && !this.isRemote(template, ctx.province);

      let freight = 0;
      if (!freeShipping && template) {
        freight = this.calcByTemplate(template, chargeUnits);
        // 偏远地区加价
        if (this.isRemote(template, ctx.province)) {
          freight = addMoney(
            freight,
            Number(template.remoteAreaSurcharge ?? 0),
          );
        }
      }

      if (!freeShipping) allFree = false;
      freightAmount = addMoney(freightAmount, freight);

      details.push({
        merchantId: isPlatform ? null : merchantKey,
        templateId: template?.id ?? null,
        templateName: template?.name ?? null,
        chargeType: template?.chargeType ?? 'BY_QUANTITY',
        chargeUnits,
        freight,
        freeShipping,
      });
    }

    return {
      freightAmount,
      templateId: details[0]?.templateId ?? null,
      templateName: details[0]?.templateName ?? null,
      freeShipping: allFree,
      details,
    };
  }

  /**
   * 按模板计算运费：首件首重 + 续件续重。
   */
  private calcByTemplate(
    template: FreightTemplate,
    chargeUnits: number,
  ): number {
    if (chargeUnits <= 0) return 0;
    const firstUnit = Math.max(1, template.firstUnit);
    const additionalUnit = Math.max(1, template.additionalUnit);
    const firstFee = Number(template.firstFee ?? 0);
    const additionalFee = Number(template.additionalFee ?? 0);

    if (chargeUnits <= firstUnit) return firstFee;

    const remaining = chargeUnits - firstUnit;
    const additionalCount = Math.ceil(remaining / additionalUnit);
    return addMoney(firstFee, mulMoney(additionalFee, additionalCount));
  }

  /**
   * 是否属于偏远地区。
   */
  private isRemote(
    template: FreightTemplate | null,
    province?: string | null,
  ): boolean {
    if (!template || !template.remoteAreas || !province) return false;
    const areas = JSON.parse(template.remoteAreas) as string[];
    return areas.includes(province);
  }

  /**
   * 解析运费模板：商家自有模板优先，其次平台默认模板。
   */
  private async resolveTemplate(
    tenantId: string,
    merchantId: string | null,
  ): Promise<FreightTemplate | null> {
    if (merchantId) {
      const own = await this.templateRepo.findOne({
        where: { tenantId, merchantId, status: 'ACTIVE' },
        order: { createdAt: 'DESC' },
      });
      if (own) return own;
    }
    return this.templateRepo.findOne({
      where: { tenantId, isDefault: true, status: 'ACTIVE' },
      order: { createdAt: 'DESC' },
    });
  }

  // ------------------------------------------------------------ 模板管理

  async createTemplate(dto: {
    tenantId: string;
    merchantId?: string | null;
    name: string;
    chargeType?: string;
    firstUnit?: number;
    firstFee?: number;
    additionalUnit?: number;
    additionalFee?: number;
    freeShippingThreshold?: number;
    remoteAreaSurcharge?: number;
    remoteAreas?: string[];
    isDefault?: boolean;
  }): Promise<FreightTemplate> {
    // 平台默认模板唯一：新建时取消同租户其他默认标记
    if (dto.isDefault) {
      await this.templateRepo.update(
        { tenantId: dto.tenantId, isDefault: true },
        { isDefault: false },
      );
    }
    return this.templateRepo.save(
      this.templateRepo.create({
        tenantId: dto.tenantId,
        merchantId: dto.merchantId ?? null,
        name: dto.name,
        chargeType: dto.chargeType ?? 'BY_QUANTITY',
        firstUnit: dto.firstUnit ?? 1,
        firstFee: String(dto.firstFee ?? 0),
        additionalUnit: dto.additionalUnit ?? 1,
        additionalFee: String(dto.additionalFee ?? 0),
        freeShippingThreshold: String(dto.freeShippingThreshold ?? 0),
        remoteAreaSurcharge: String(dto.remoteAreaSurcharge ?? 0),
        remoteAreas: dto.remoteAreas ? JSON.stringify(dto.remoteAreas) : null,
        isDefault: dto.isDefault ?? false,
        status: 'ACTIVE',
      }),
    );
  }

  async listTemplates(params: {
    tenantId: string;
    merchantId?: string;
  }): Promise<FreightTemplate[]> {
    const qb = this.templateRepo
      .createQueryBuilder('f')
      .where('f.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.merchantId !== undefined) {
      qb.andWhere('f.merchantId = :merchantId', {
        merchantId: params.merchantId,
      });
    }
    return qb.orderBy('f.createdAt', 'DESC').getMany();
  }

  async updateTemplate(
    id: string,
    dto: Partial<{
      name: string;
      chargeType: string;
      firstUnit: number;
      firstFee: number;
      additionalUnit: number;
      additionalFee: number;
      freeShippingThreshold: number;
      remoteAreaSurcharge: number;
      remoteAreas: string[];
      isDefault: boolean;
      status: string;
    }>,
  ): Promise<FreightTemplate> {
    const template = await this.templateRepo.findOne({ where: { id } });
    if (!template) throw new Error('运费模板不存在');

    if (dto.isDefault) {
      await this.templateRepo.update(
        { tenantId: template.tenantId, isDefault: true },
        { isDefault: false },
      );
      template.isDefault = true;
    }
    if (dto.name !== undefined) template.name = dto.name;
    if (dto.chargeType !== undefined) template.chargeType = dto.chargeType;
    if (dto.firstUnit !== undefined) template.firstUnit = dto.firstUnit;
    if (dto.firstFee !== undefined) template.firstFee = String(dto.firstFee);
    if (dto.additionalUnit !== undefined) {
      template.additionalUnit = dto.additionalUnit;
    }
    if (dto.additionalFee !== undefined) {
      template.additionalFee = String(dto.additionalFee);
    }
    if (dto.freeShippingThreshold !== undefined) {
      template.freeShippingThreshold = String(dto.freeShippingThreshold);
    }
    if (dto.remoteAreaSurcharge !== undefined) {
      template.remoteAreaSurcharge = String(dto.remoteAreaSurcharge);
    }
    if (dto.remoteAreas !== undefined) {
      template.remoteAreas = JSON.stringify(dto.remoteAreas);
    }
    if (dto.status !== undefined) template.status = dto.status;

    return this.templateRepo.save(template);
  }
}
