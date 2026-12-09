import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SplitRule } from '../../database/entities/billing.split-rule.entity';
import { SplitRecord } from '../../database/entities/billing.split-record.entity';
import { OutboxService } from '../../common/modules/outbox/outbox.service';
import { generateBizNo } from '../../common/utils/id';
import { addMoney, clampMoney, subMoney } from '../../common/utils/money';
import { BusinessException } from '../../common/errors/business.exception';
import { BizCode } from '../../common/errors/error-codes';

export interface CreatePendingSplitDto {
  tenantId: string;
  orderId: string;
  orderNo: string;
  /** 实付金额（分，整数） */
  payAmount: number;
  merchantId?: string;
}

export interface UpsertSplitRuleDto {
  tenantId: string;
  merchantId?: string | null;
  level: string;
  /** 比例，基点整数（10000 = 100%） */
  ratio: number;
  priority?: number;
  receiverType?: string;
  receiverId?: string | null;
  effectiveFrom?: Date;
  effectiveTo?: Date;
  remark?: string;
}

/**
 * 多级分账服务（文档 28.3）。
 *
 * 分账主体：平台 + 一级经销商 + 二级经销商（可选终端渠道）。
 * 金额约束：分账总额不得超过实付金额，误差进平台账户；不足时按优先级分摊并记录差异。
 * 幂等键：订单号 + 分账规则版本。
 */
@Injectable()
export class SplitService {
  private readonly logger = new Logger(SplitService.name);

  constructor(
    @InjectRepository(SplitRule)
    private readonly ruleRepo: Repository<SplitRule>,
    @InjectRepository(SplitRecord)
    private readonly recordRepo: Repository<SplitRecord>,
    private readonly outbox: OutboxService,
  ) {}

  /** 规则列表 */
  async listRules(params: {
    tenantId: string;
    merchantId?: string;
    status?: string;
  }): Promise<SplitRule[]> {
    const qb = this.ruleRepo
      .createQueryBuilder('r')
      .where('r.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.merchantId) {
      qb.andWhere('r.merchantId = :merchantId', { merchantId: params.merchantId });
    }
    if (params.status) {
      qb.andWhere('r.status = :status', { status: params.status });
    }
    return qb.orderBy('r.ruleVersion', 'DESC').getMany();
  }

  /**
   * 维护规则：同 merchantId + level 已有 ACTIVE 规则时新增版本，不覆盖历史。
   */
  async upsertRule(dto: UpsertSplitRuleDto): Promise<SplitRule> {
    if (!Number.isInteger(dto.ratio) || dto.ratio < 0 || dto.ratio > 10000) {
      throw new BadRequestException('分账比例必须是 0~10000 的基点整数');
    }

    const existing = await this.ruleRepo.findOne({
      where: {
        tenantId: dto.tenantId,
        merchantId: dto.merchantId ?? null,
        level: dto.level,
        status: 'ACTIVE',
      },
      order: { ruleVersion: 'DESC' },
    });

    // 停用旧版本
    if (existing) {
      existing.status = 'DISABLED';
      await this.ruleRepo.save(existing);
    }

    return this.ruleRepo.save(
      this.ruleRepo.create({
        tenantId: dto.tenantId,
        merchantId: dto.merchantId ?? null,
        level: dto.level,
        ratio: dto.ratio,
        priority: dto.priority ?? 100,
        ruleVersion: (existing?.ruleVersion ?? 0) + 1,
        receiverType: dto.receiverType ?? 'PLATFORM',
        receiverId: dto.receiverId ?? null,
        effectiveFrom: dto.effectiveFrom ?? new Date(),
        effectiveTo: dto.effectiveTo ?? null,
        status: 'ACTIVE',
        remark: dto.remark ?? null,
      }),
    );
  }

  /**
   * 生成待分账记录（支付成功后调用）。
   *
   * 幂等：同 orderId + ruleVersion 已存在记录时直接返回。
   */
  async createPendingSplit(dto: CreatePendingSplitDto): Promise<SplitRecord[]> {
    if (!Number.isInteger(dto.payAmount) || dto.payAmount < 0) {
      throw new BadRequestException('实付金额必须为非负整数分');
    }

    const rules = await this.resolveActiveRules(dto.tenantId, dto.merchantId);
    if (!rules.length) {
      throw new BusinessException(BizCode.RESOURCE_NOT_FOUND, '未找到生效的分账规则');
    }

    const totalRatio = addMoney(...rules.map((r) => r.ratio));
    if (totalRatio > 10000) {
      throw new BadRequestException(
        `分账规则比例合计超过 100%（${totalRatio} 基点），拒绝生成分账`,
      );
    }
    const ruleVersion = Math.max(...rules.map((r) => r.ruleVersion));

    // 幂等检查
    const existing = await this.recordRepo.find({
      where: {
        tenantId: dto.tenantId,
        orderId: dto.orderId,
        ruleVersion,
      },
    });
    if (existing.length) return existing;

    // 按优先级排序后计算金额，尾差归集到平台
    const sorted = [...rules].sort((a, b) => a.priority - b.priority);
    let allocated = 0;
    const amounts = new Map<string, number>();
    for (const rule of sorted) {
      const amount = Math.floor((dto.payAmount * rule.ratio) / 10000);
      amounts.set(rule.id, amount);
      allocated = addMoney(allocated, amount);
    }

    // 尾差（含规则不足 100% 的差额）归集到平台账户
    const platformRule = sorted.find((r) => r.level === 'PLATFORM' || r.receiverType === 'PLATFORM');
    const remainder = subMoney(dto.payAmount, allocated);
    if (remainder > 0) {
      if (platformRule) {
        amounts.set(platformRule.id, addMoney(amounts.get(platformRule.id) ?? 0, remainder));
      } else {
        // 无平台规则时插入一条平台尾差记录
        amounts.set('__platform_tail__', remainder);
      }
    }

    const records: SplitRecord[] = [];
    for (const rule of sorted) {
      const amount = amounts.get(rule.id) ?? 0;
      const detail: any = { ratio: rule.ratio, priority: rule.priority };
      if (platformRule?.id === rule.id && remainder > 0) {
        detail.tailAmount = remainder;
        detail.tailReason = totalRatio < 10000 ? '规则比例不足，差额归集平台' : '尾差归集平台';
      }
      records.push(
        this.recordRepo.create({
          splitNo: generateBizNo('SPL'),
          tenantId: dto.tenantId,
          orderId: dto.orderId,
          orderNo: dto.orderNo,
          payAmount: String(dto.payAmount),
          ruleId: rule.id,
          ruleVersion,
          level: rule.level,
          receiverType: rule.receiverType,
          receiverId: rule.receiverId,
          amount: String(amount),
          ratio: rule.ratio,
          status: 'PENDING',
          confirmAt: null,
          idempotencyKey: `${dto.orderNo}:v${ruleVersion}:${rule.id}`,
          detail: JSON.stringify(detail),
        }),
      );
    }

    if (amounts.has('__platform_tail__')) {
      records.push(
        this.recordRepo.create({
          splitNo: generateBizNo('SPL'),
          tenantId: dto.tenantId,
          orderId: dto.orderId,
          orderNo: dto.orderNo,
          payAmount: String(dto.payAmount),
          ruleId: null,
          ruleVersion,
          level: 'PLATFORM',
          receiverType: 'PLATFORM',
          receiverId: null,
          amount: String(amounts.get('__platform_tail__')),
          ratio: 10000 - totalRatio,
          status: 'PENDING',
          confirmAt: null,
          idempotencyKey: `${dto.orderNo}:v${ruleVersion}:platform_tail`,
          detail: JSON.stringify({ tailAmount: remainder, tailReason: '规则中无平台主体，尾差归集平台' }),
        }),
      );
    }

    const saved = await this.recordRepo.save(records);

    // 总额校验：不得超过实付金额
    const total = saved.reduce((sum, r) => addMoney(sum, Number(r.amount)), 0);
    if (total > dto.payAmount) {
      throw new BusinessException(BizCode.SPLIT_AMOUNT_EXCEEDED, '分账总额超过实付金额');
    }

    this.logger.log(`订单 ${dto.orderNo} 生成 ${saved.length} 条待分账记录，合计 ${total} 分`);
    return saved;
  }

  /** 解析当前生效规则：商家规则优先，未命中则取平台通用规则 */
  private async resolveActiveRules(tenantId: string, merchantId?: string): Promise<SplitRule[]> {
    const now = new Date();
    const qb = this.ruleRepo
      .createQueryBuilder('r')
      .where('r.tenantId = :tenantId', { tenantId })
      .andWhere('r.status = :status', { status: 'ACTIVE' })
      .andWhere('(r.effectiveFrom IS NULL OR r.effectiveFrom <= :now)', { now })
      .andWhere('(r.effectiveTo IS NULL OR r.effectiveTo >= :now)', { now });

    if (merchantId) {
      qb.andWhere('(r.merchantId = :merchantId OR r.merchantId IS NULL)', { merchantId });
    } else {
      qb.andWhere('r.merchantId IS NULL');
    }

    const all = await qb.orderBy('r.ruleVersion', 'DESC').getMany();
    // 同 level 去重：商家规则优先于平台通用规则
    const levelMap = new Map<string, SplitRule>();
    for (const rule of all) {
      const key = rule.level;
      const existing = levelMap.get(key);
      if (!existing || (rule.merchantId && !existing.merchantId)) {
        levelMap.set(key, rule);
      }
    }
    return Array.from(levelMap.values());
  }

  /** 确认分账（履约完成或售后期满后调用），幂等 */
  async confirmSplit(orderId: string, operatorId?: string): Promise<SplitRecord[]> {
    const records = await this.recordRepo.find({ where: { orderId } });
    if (!records.length) throw new NotFoundException('订单无分账记录');

    const alreadyConfirmed = records.every((r) => r.status === 'CONFIRMED');
    if (alreadyConfirmed) return records;

    const confirmedAt = new Date();
    for (const record of records) {
      if (record.status === 'PENDING') {
        record.status = 'CONFIRMED';
        record.confirmAt = confirmedAt;
        const detail = record.detail ? JSON.parse(record.detail) : {};
        detail.confirmedBy = operatorId ?? 'SYSTEM';
        record.detail = JSON.stringify(detail);
      }
    }
    const saved = await this.recordRepo.save(records);

    await this.outbox.enqueue(
      'billing.split.confirmed',
      'ecommerce.billing.events',
      orderId,
      {
        orderId,
        orderNo: saved[0].orderNo,
        tenantId: saved[0].tenantId,
        totalAmount: saved.reduce((sum, r) => addMoney(sum, Number(r.amount)), 0),
        confirmedAt,
      },
    );

    return saved;
  }

  /** 分账记录列表 */
  async listSplits(params: {
    tenantId: string;
    orderId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: SplitRecord[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.recordRepo
      .createQueryBuilder('s')
      .where('s.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.orderId) qb.andWhere('s.orderId = :orderId', { orderId: params.orderId });
    if (params.status) qb.andWhere('s.status = :status', { status: params.status });
    const [list, total] = await qb
      .orderBy('s.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total };
  }

  /**
   * 订单已归属平台的金额（分），供结算佣金基数扣减。
   * 应用层批量查询，不跨域 JOIN。
   */
  async sumPlatformAmount(tenantId: string, orderIds: string[]): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    if (!orderIds.length) return result;
    const records = await this.recordRepo.find({
      where: { tenantId, status: 'CONFIRMED' },
    });
    const filtered = records.filter((r) => orderIds.includes(r.orderId));
    for (const r of filtered) {
      if (r.level === 'PLATFORM' || r.receiverType === 'PLATFORM') {
        result.set(r.orderId, addMoney(result.get(r.orderId) ?? 0, Number(r.amount)));
      }
    }
    return result;
  }
}
