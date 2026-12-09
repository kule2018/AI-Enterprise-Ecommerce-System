import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { CurrencyRate } from '../../database/entities/common.currency-rate.entity';
import { TaxRule } from '../../database/entities/common.tax-rule.entity';
import {
  convertMinorUnits,
  minorUnits,
  roundHalfEven,
  SUPPORTED_CURRENCIES,
} from '../../common/utils/currency';

/**
 * 多币种与跨境税费服务（文档 27.2 / 27.3）。
 *
 * - 汇率带生效时间与来源，换算时记录使用的汇率快照，保证历史可复现；
 * - 金额以最小货币单位整数存储，跨位数币种换算统一走银行家舍入；
 * - 跨境税费按可配置规则计算，税费单独列示。
 */
@Injectable()
export class CurrencyService {
  private readonly logger = new Logger(CurrencyService.name);

  constructor(
    @InjectRepository(CurrencyRate)
    private readonly rateRepo: Repository<CurrencyRate>,
    @InjectRepository(TaxRule)
    private readonly taxRuleRepo: Repository<TaxRule>,
  ) {}

  /** 币种字典 */
  listCurrencies(): Array<{
    code: string;
    minorUnits: number;
    label: string;
  }> {
    return SUPPORTED_CURRENCIES.map((code) => ({
      code,
      minorUnits: minorUnits(code),
      label: code,
    }));
  }

  /** 汇率列表 */
  async listRates(params: {
    tenantId: string;
    baseCurrency?: string;
    quoteCurrency?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.rateRepo
      .createQueryBuilder('r')
      .where('r.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.baseCurrency) {
      qb.andWhere('r.baseCurrency = :baseCurrency', {
        baseCurrency: params.baseCurrency,
      });
    }
    if (params.quoteCurrency) {
      qb.andWhere('r.quoteCurrency = :quoteCurrency', {
        quoteCurrency: params.quoteCurrency,
      });
    }
    const [list, total] = await qb
      .orderBy('r.effectiveAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((r) => ({
        id: r.id,
        baseCurrency: r.baseCurrency,
        quoteCurrency: r.quoteCurrency,
        rate: r.rate,
        effectiveAt: r.effectiveAt,
        expiresAt: r.expiresAt,
        source: r.source,
        status: r.status,
        createdAt: r.createdAt,
      })),
      total,
    };
  }

  /** 维护汇率（新增一条生效版本，历史版本保留） */
  async upsertRate(dto: {
    tenantId: string;
    baseCurrency: string;
    quoteCurrency: string;
    rate: string;
    effectiveAt?: Date;
    source?: string;
  }): Promise<any> {
    const rate = Number(dto.rate);
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new NotFoundException('汇率必须为正数');
    }
    const saved = await this.rateRepo.save(
      this.rateRepo.create({
        tenantId: dto.tenantId,
        baseCurrency: dto.baseCurrency.toUpperCase(),
        quoteCurrency: dto.quoteCurrency.toUpperCase(),
        rate: String(rate),
        effectiveAt: dto.effectiveAt ?? new Date(),
        source: dto.source ?? 'MANUAL',
        status: 'ACTIVE',
      }),
    );
    this.logger.log(
      `汇率已更新: ${saved.baseCurrency}->${saved.quoteCurrency} = ${saved.rate}`,
    );
    return saved;
  }

  /**
   * 金额换算：返回换算结果与使用的汇率快照（历史可复现）。
   */
  async convert(params: {
    tenantId: string;
    amount: number;
    from: string;
    to: string;
    at?: Date;
  }): Promise<{
    amount: number;
    from: string;
    to: string;
    rate: number;
    rateId: string | null;
    rateEffectiveAt: Date | null;
    convertedAt: string;
  }> {
    const from = params.from.toUpperCase();
    const to = params.to.toUpperCase();
    const at = params.at ?? new Date();

    if (from === to) {
      return {
        amount: Math.round(params.amount),
        from,
        to,
        rate: 1,
        rateId: null,
        rateEffectiveAt: null,
        convertedAt: at.toISOString(),
      };
    }

    const rate = await this.resolveRate(params.tenantId, from, to, at);
    const amount = convertMinorUnits(params.amount, from, to, rate.value);
    return {
      amount,
      from,
      to,
      rate: rate.value,
      rateId: rate.id,
      rateEffectiveAt: rate.effectiveAt,
      convertedAt: at.toISOString(),
    };
  }

  /** 解析汇率：直连 → 反向（取倒数） */
  private async resolveRate(
    tenantId: string,
    from: string,
    to: string,
    at: Date,
  ): Promise<{ value: number; id: string | null; effectiveAt: Date | null }> {
    const direct = await this.findRate(tenantId, from, to, at);
    if (direct) {
      return { value: Number(direct.rate), id: direct.id, effectiveAt: direct.effectiveAt };
    }
    const inverse = await this.findRate(tenantId, to, from, at);
    if (inverse) {
      const value = 1 / Number(inverse.rate);
      return {
        value: roundHalfEven(value * 1e8) / 1e8,
        id: inverse.id,
        effectiveAt: inverse.effectiveAt,
      };
    }
    throw new NotFoundException(`未找到汇率: ${from} -> ${to}`);
  }

  /** 取指定时点生效的汇率版本 */
  private async findRate(
    tenantId: string,
    baseCurrency: string,
    quoteCurrency: string,
    at: Date,
  ): Promise<CurrencyRate | null> {
    const qb = this.rateRepo
      .createQueryBuilder('r')
      .where('r.tenantId = :tenantId', { tenantId })
      .andWhere('r.baseCurrency = :baseCurrency', { baseCurrency })
      .andWhere('r.quoteCurrency = :quoteCurrency', { quoteCurrency })
      .andWhere('r.status = :status', { status: 'ACTIVE' })
      .andWhere('r.effectiveAt <= :at', { at })
      .orderBy('r.effectiveAt', 'DESC');
    return qb.getOne();
  }

  // ------------------------------------------------------------ 跨境税费

  /** 税费规则列表 */
  async listTaxRules(tenantId: string): Promise<any[]> {
    const rules = await this.taxRuleRepo.find({
      where: { tenantId },
      order: { taxType: 'ASC' },
    });
    return rules.map((r) => ({
      id: r.id,
      taxType: r.taxType,
      regions: r.regions.split(','),
      thresholdAmount: Number(r.thresholdAmount),
      rate: r.rate,
      fixedAmount: Number(r.fixedAmount),
      currency: r.currency,
      status: r.status,
    }));
  }

  /**
   * 计算跨境税费：起征额内不征税，超出部分按基点计税，再加固定附加。
   */
  async calculateTax(params: {
    tenantId: string;
    amount: number;
    region: string;
    currency?: string;
  }): Promise<{ taxAmount: number; totalAmount: number; details: any[] }> {
    const rules = await this.taxRuleRepo.find({
      where: { tenantId: params.tenantId, status: 'ACTIVE' },
    });
    const details: any[] = [];
    let taxAmount = 0;

    for (const rule of rules) {
      const regions = rule.regions.split(',');
      if (!regions.includes('*') && !regions.includes(params.region)) {
        continue;
      }
      const threshold = Number(rule.thresholdAmount);
      if (params.amount <= threshold) {
        details.push({
          taxType: rule.taxType,
          taxableAmount: 0,
          taxAmount: 0,
          reason: '未达起征额',
        });
        continue;
      }
      const taxable = params.amount - threshold;
      const tax = roundHalfEven((taxable * rule.rate) / 10000) + Number(rule.fixedAmount);
      taxAmount += tax;
      details.push({
        taxType: rule.taxType,
        taxableAmount: taxable,
        rate: rule.rate,
        taxAmount: tax,
        fixedAmount: Number(rule.fixedAmount),
      });
    }

    return {
      taxAmount,
      totalAmount: params.amount + taxAmount,
      details,
    };
  }

  /** 维护税费规则 */
  async upsertTaxRule(dto: {
    tenantId: string;
    taxType: string;
    regions?: string[];
    thresholdAmount?: number;
    rate?: number;
    fixedAmount?: number;
    currency?: string;
  }): Promise<any> {
    const saved = await this.taxRuleRepo.save(
      this.taxRuleRepo.create({
        tenantId: dto.tenantId,
        taxType: dto.taxType,
        regions: (dto.regions ?? ['*']).join(','),
        thresholdAmount: String(dto.thresholdAmount ?? 0),
        rate: dto.rate ?? 0,
        fixedAmount: String(dto.fixedAmount ?? 0),
        currency: dto.currency ?? 'CNY',
        status: 'ACTIVE',
      }),
    );
    return saved;
  }
}
