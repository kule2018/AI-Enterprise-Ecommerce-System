import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, MoreThan, In } from 'typeorm';
import { Blacklist } from '../../database/entities/risk.blacklist.entity';
import { RiskRule } from '../../database/entities/risk.rule.entity';
import { RiskRecord } from '../../database/entities/risk.record.entity';
import { Order } from '../../database/entities/order.order.entity';
import { Payment } from '../../database/entities/payment.payment.entity';

/**
 * 风控服务（文档 11.4 风控管理 / 11.5 AI 交易风控）。
 * 规则 + 模型双驱动：规则命中给出硬约束，AI 评分给出软权重，融合为风险分。
 */
@Injectable()
export class RiskService {
  private readonly logger = new Logger(RiskService.name);
  /** 风险分阈值 */
  private readonly reviewThreshold = 60;
  private readonly blockThreshold = 85;

  constructor(
    @InjectRepository(Blacklist)
    private readonly blacklistRepo: Repository<Blacklist>,
    @InjectRepository(RiskRule) private readonly ruleRepo: Repository<RiskRule>,
    @InjectRepository(RiskRecord)
    private readonly recordRepo: Repository<RiskRecord>,
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
  ) {}

  // ------------------------------------------------------------ 黑名单

  async addBlacklist(params: {
    tenantId: string;
    type: string;
    value: string;
    reason?: string;
    expireAt?: Date;
  }): Promise<Blacklist> {
    return this.blacklistRepo.save(
      this.blacklistRepo.create({
        tenantId: params.tenantId,
        type: params.type,
        value: params.value,
        reason: params.reason ?? null,
        expireAt: params.expireAt ?? null,
        status: 'ACTIVE',
      }),
    );
  }

  async listBlacklist(params: {
    tenantId: string;
    type?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.blacklistRepo
      .createQueryBuilder('b')
      .where('b.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.type) qb.andWhere('b.type = :type', { type: params.type });
    const [list, total] = await qb
      .orderBy('b.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total };
  }

  async removeBlacklist(id: string): Promise<void> {
    await this.blacklistRepo.update({ id }, { status: 'INACTIVE' });
  }

  /** 检查是否命中黑名单 */
  async checkBlacklist(
    tenantId: string,
    type: string,
    value: string,
  ): Promise<Blacklist | null> {
    if (!value) return null;
    const now = new Date();
    const list = await this.blacklistRepo.find({
      where: { tenantId, type, value, status: 'ACTIVE' },
    });
    return (
      list.find((b) => !b.expireAt || b.expireAt.getTime() > now.getTime()) ?? null
    );
  }

  // ------------------------------------------------------------ 规则

  async createRule(params: {
    tenantId: string;
    name: string;
    type: string;
    config?: any;
    action?: string;
    weight?: number;
  }): Promise<RiskRule> {
    return this.ruleRepo.save(
      this.ruleRepo.create({
        tenantId: params.tenantId,
        name: params.name,
        type: params.type,
        config: params.config ? JSON.stringify(params.config) : null,
        action: params.action ?? 'BLOCK',
        weight: params.weight ?? 50,
        status: 'ACTIVE',
      }),
    );
  }

  async listRules(tenantId: string): Promise<RiskRule[]> {
    return this.ruleRepo.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
  }

  async updateRule(
    id: string,
    dto: Partial<{ name: string; action: string; weight: number; status: string }>,
  ): Promise<RiskRule> {
    const rule = await this.ruleRepo.findOne({ where: { id } });
    if (!rule) throw new Error('风控规则不存在');
    Object.assign(rule, dto);
    return this.ruleRepo.save(rule);
  }

  // ------------------------------------------------------ 交易风控评估

  /**
   * 对一笔订单做风控评估。
   * 返回 { decision, riskScore, hitRules }
   */
  async evaluate(params: {
    tenantId: string;
    userId: string;
    orderId?: string;
    amount: number;
    ip?: string;
    phone?: string;
  }): Promise<{
    decision: 'ALLOW' | 'REVIEW' | 'BLOCK';
    riskScore: number;
    hitRules: string[];
    riskType: string;
  }> {
    const hitRules: string[] = [];
    let score = 0;
    let riskType = 'NORMAL';

    // 1) 黑名单硬拦截
    const userBlack = await this.checkBlacklist(
      params.tenantId,
      'BLACK_USER',
      params.userId,
    );
    if (userBlack) {
      return {
        decision: 'BLOCK',
        riskScore: 100,
        hitRules: [`用户命中黑名单: ${userBlack.reason ?? ''}`],
        riskType: 'BLACKLIST',
      };
    }
    if (params.phone) {
      const phoneBlack = await this.checkBlacklist(
        params.tenantId,
        'BLACK_PHONE',
        params.phone,
      );
      if (phoneBlack) {
        return {
          decision: 'BLOCK',
          riskScore: 100,
          hitRules: [`手机号命中黑名单: ${phoneBlack.reason ?? ''}`],
          riskType: 'BLACKLIST',
        };
      }
    }
    if (params.ip) {
      const ipBlack = await this.checkBlacklist(
        params.tenantId,
        'BLACK_IP',
        params.ip,
      );
      if (ipBlack) {
        return {
          decision: 'BLOCK',
          riskScore: 100,
          hitRules: [`IP 命中黑名单: ${ipBlack.reason ?? ''}`],
          riskType: 'BLACKLIST',
        };
      }
    }

    // 2) 规则引擎
    const rules = await this.ruleRepo.find({
      where: { tenantId: params.tenantId, status: 'ACTIVE' },
    });
    for (const rule of rules) {
      const config = rule.config ? JSON.parse(rule.config) : {};
      const hit =
        rule.type === 'FREQUENCY'
          ? await this.matchFrequency(config, params)
          : this.matchRule(rule, config, params);
      if (hit) {
        score += rule.weight;
        hitRules.push(`规则命中: ${rule.name}`);
        if (rule.type === 'AMOUNT' || rule.type === 'LIMIT') {
          riskType = 'ABNORMAL_AMOUNT';
        } else if (rule.type === 'FREQUENCY') {
          riskType = 'ABNORMAL_FREQUENCY';
        } else {
          riskType = 'SUSPICIOUS';
        }
      }
    }

    // 3) 频次统计（刷单识别）
    const recentOrders = await this.orderRepo.count({
      where: {
        tenantId: params.tenantId,
        userId: params.userId,
        createdAt: Between(
          new Date(Date.now() - 60 * 60 * 1000),
          new Date(),
        ),
      },
    });
    if (recentOrders >= 5) {
      score += 30;
      hitRules.push(`近 1 小时下单 ${recentOrders} 笔，疑似刷单`);
      riskType = 'BRUSH_ORDER';
    }

    // 4) AI 评分（模型侧软权重，与规则融合）
    const aiScore = await this.modelScore(params);
    score = Math.round(score * 0.6 + aiScore * 0.4);
    if (aiScore >= 70) {
      hitRules.push(`模型评估风险分 ${aiScore}`);
      if (riskType === 'NORMAL') riskType = 'SUSPICIOUS';
    }

    const decision =
      score >= this.blockThreshold
        ? 'BLOCK'
        : score >= this.reviewThreshold
          ? 'REVIEW'
          : 'ALLOW';

    return { decision, riskScore: score, hitRules, riskType };
  }

  private matchRule(
    rule: RiskRule,
    config: any,
    params: { amount: number; userId: string; tenantId: string },
  ): boolean {
    switch (rule.type) {
      case 'AMOUNT':
      case 'LIMIT':
        return (
          config.maxAmount !== undefined &&
          params.amount > Number(config.maxAmount)
        );
      default:
        return false;
    }
  }

  /**
   * 频次规则：统计窗口内下单笔数是否超限。
   * config: { maxCount, window } —— window 单位分钟。
   */
  private async matchFrequency(
    config: any,
    params: { tenantId: string; userId: string },
  ): Promise<boolean> {
    if (config.maxCount === undefined || config.window === undefined) {
      return false;
    }
    const windowMs = Number(config.window) * 60 * 1000;
    const count = await this.orderRepo.count({
      where: {
        tenantId: params.tenantId,
        userId: params.userId,
        createdAt: Between(new Date(Date.now() - windowMs), new Date()),
      },
    });
    return count >= Number(config.maxCount);
  }

  /**
   * AI 模型评分（可对接真实模型服务）。
   * 当前使用行为特征启发式打分，保证离线可运行。
   */
  private async modelScore(params: {
    tenantId: string;
    userId: string;
    amount: number;
  }): Promise<number> {
    const orderCount = await this.orderRepo.count({
      where: { tenantId: params.tenantId, userId: params.userId },
    });
    const paymentCount = await this.paymentRepo.count({
      where: { tenantId: params.tenantId, userId: params.userId },
    });

    let score = 10;
    // 新用户大额
    if (orderCount <= 1 && params.amount > 500000) score += 40;
    // 支付成功率低
    if (orderCount > 3 && paymentCount / orderCount < 0.6) score += 30;
    // 金额异常大
    if (params.amount > 2000000) score += 25;
    return Math.min(100, score);
  }

  /** 记录风险事件 */
  async record(params: {
    tenantId: string;
    userId: string;
    orderId?: string;
    riskType: string;
    riskScore: number;
    hitRules: string[];
    decision: string;
    detail?: any;
  }): Promise<RiskRecord> {
    return this.recordRepo.save(
      this.recordRepo.create({
        tenantId: params.tenantId,
        userId: params.userId,
        orderId: params.orderId ?? null,
        riskType: params.riskType,
        riskScore: params.riskScore,
        hitRules: JSON.stringify(params.hitRules),
        decision: params.decision,
        status: params.decision === 'ALLOW' ? 'APPROVED' : 'PENDING',
        detail: params.detail ? JSON.stringify(params.detail) : null,
      }),
    );
  }

  async listRecords(params: {
    tenantId: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.recordRepo
      .createQueryBuilder('r')
      .where('r.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.status) {
      qb.andWhere('r.status = :status', { status: params.status });
    }
    const [list, total] = await qb
      .orderBy('r.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((r) => ({
        id: r.id,
        userId: r.userId,
        orderId: r.orderId,
        riskType: r.riskType,
        riskScore: r.riskScore,
        decision: r.decision,
        status: r.status,
        hitRules: r.hitRules ? JSON.parse(r.hitRules) : [],
        createdAt: r.createdAt,
      })),
      total,
    };
  }

  async auditRecord(
    id: string,
    auditorId: string,
    approved: boolean,
  ): Promise<RiskRecord> {
    const record = await this.recordRepo.findOne({ where: { id } });
    if (!record) throw new Error('风险记录不存在');
    record.status = approved ? 'APPROVED' : 'REJECTED';
    record.auditorId = auditorId;
    return this.recordRepo.save(record);
  }
}
