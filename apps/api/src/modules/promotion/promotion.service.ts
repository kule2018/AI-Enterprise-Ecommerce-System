import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan, LessThan, In } from 'typeorm';
import { Coupon } from '../../database/entities/promotion.coupon.entity';
import { UserCoupon } from '../../database/entities/promotion.user-coupon.entity';
import { Promotion } from '../../database/entities/promotion.promotion.entity';
import { DiscountStackRule } from '../../database/entities/promotion.stack-rule.entity';
import { User } from '../../database/entities/user.user.entity';
import {
  DiscountDetail,
  DiscountSource,
  DiscountStackPolicy,
} from '../../common/constants/enums';
import { addMoney, mulMoney, rateMoney, subMoney } from '../../common/utils/money';

export interface DiscountContext {
  tenantId: string;
  userId: string;
  /** 商品行：{ skuId, spuId, categoryId, merchantId, quantity, unitPrice(分) } */
  items: Array<{
    skuId: string;
    spuId: string;
    categoryId?: string | null;
    merchantId?: string | null;
    quantity: number;
    unitPrice: number;
  }>;
  couponId?: string;
}

export interface DiscountResult {
  totalAmount: number;
  discountAmount: number;
  payAmount: number;
  appliedCoupon?: {
    userCouponId: string;
    name: string;
    amount: number;
  };
  lineDiscounts: Record<string, number>;
  /** 优惠明细（可解释、可复现） */
  details: DiscountDetail[];
}

/** 优惠候选：裁决前的单个优惠提案 */
interface DiscountCandidate {
  source: DiscountSource;
  sourceId: string;
  name: string;
  type: string;
  /** 该优惠单独计算时的力度（分） */
  amount: number;
  /** 计算该优惠时的计价基数（分） */
  baseAmount: number;
  /** 命中的优惠类型，用于分组裁决 */
  typeKey: string;
  /** 优先级，数值越小越优先 */
  priority: number;
  /** 关联的用户券 id */
  userCouponId?: string;
}

/**
 * 营销服务：优惠券、满减、限时活动、会员价、批量折扣（文档 11.1 / 17 章）。
 *
 * 优惠计算采用「候选收集 → 策略裁决 → 顺序应用」三段式：
 * 1) 候选收集：活动与券各自算出独立优惠力度，互不干扰；
 * 2) 策略裁决：按叠加规则分组，同组用 EXCLUSIVE / PRIORITY / STACKABLE 裁决；
 * 3) 顺序应用：裁决后的优惠按固定顺序扣减，产出可解释的优惠明细。
 * 金额一律以分计算。
 */
@Injectable()
export class PromotionService {
  private readonly logger = new Logger(PromotionService.name);

  constructor(
    @InjectRepository(Coupon) private readonly couponRepo: Repository<Coupon>,
    @InjectRepository(UserCoupon)
    private readonly userCouponRepo: Repository<UserCoupon>,
    @InjectRepository(Promotion)
    private readonly promotionRepo: Repository<Promotion>,
    @InjectRepository(DiscountStackRule)
    private readonly stackRuleRepo: Repository<DiscountStackRule>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  /**
   * 计算优惠：候选收集 → 策略裁决 → 顺序应用。
   */
  async calculate(ctx: DiscountContext): Promise<DiscountResult> {
    const totalAmount = ctx.items.reduce(
      (sum, item) => sum + mulMoney(item.unitPrice, item.quantity),
      0,
    );

    // ---------- 1) 候选收集 ----------
    const candidates = await this.collectCandidates(ctx, totalAmount);

    // ---------- 2) 策略裁决 ----------
    const rules = await this.activeStackRules(ctx.tenantId);
    const selected = this.resolveByPolicy(candidates, rules);

    // ---------- 3) 顺序应用 ----------
    const details: DiscountDetail[] = [];
    let current = totalAmount;
    let discountAmount = 0;
    let appliedCoupon: DiscountResult['appliedCoupon'];

    for (const candidate of selected) {
      if (candidate.amount <= 0) continue;
      // 优惠不得超过当前剩余应付金额
      const amount = Math.min(candidate.amount, current);
      if (amount <= 0) break;

      current = subMoney(current, amount);
      discountAmount = addMoney(discountAmount, amount);

      details.push({
        source: candidate.source,
        sourceId: candidate.sourceId,
        name: candidate.name,
        type: candidate.type,
        amount,
        baseAmount: candidate.baseAmount,
        priority: candidate.priority,
      });

      if (candidate.source === DiscountSource.COUPON && candidate.userCouponId) {
        appliedCoupon = {
          userCouponId: candidate.userCouponId,
          name: candidate.name,
          amount,
        };
      }
    }

    const payAmount = Math.max(0, current);

    // 行级优惠分摊（按行金额比例，末行兜底保证总额一致）
    const lineDiscounts: Record<string, number> = {};
    if (totalAmount > 0 && discountAmount > 0) {
      let allocated = 0;
      ctx.items.forEach((item, idx) => {
        const lineAmount = mulMoney(item.unitPrice, item.quantity);
        const share =
          idx === ctx.items.length - 1
            ? subMoney(discountAmount, allocated)
            : Math.round((lineAmount * discountAmount) / totalAmount);
        lineDiscounts[item.skuId] = share;
        allocated = addMoney(allocated, share);
      });
    }

    return {
      totalAmount,
      discountAmount,
      payAmount,
      appliedCoupon,
      lineDiscounts,
      details,
    };
  }

  /**
   * 收集全部优惠候选：活动优惠与券优惠各自独立计算，互不影响。
   */
  private async collectCandidates(
    ctx: DiscountContext,
    totalAmount: number,
  ): Promise<DiscountCandidate[]> {
    const candidates: DiscountCandidate[] = [];

    // 1) 促销活动（满减 / 限时 / 批量折扣 / 会员价）
    const activities = await this.activeActivities(ctx.tenantId);
    const user = await this.userRepo.findOne({
      where: { id: ctx.userId, tenantId: ctx.tenantId },
    });
    const memberLevel = Number(user?.memberLevel ?? 0);
    const totalQuantity = ctx.items.reduce(
      (sum, item) => sum + item.quantity,
      0,
    );

    for (const activity of activities) {
      const rules = activity.rules ? JSON.parse(activity.rules) : {};
      const discount = this.applyActivity(
        activity,
        ctx,
        totalAmount,
        memberLevel,
        totalQuantity,
      );
      if (discount <= 0) continue;
      candidates.push({
        source: DiscountSource.ACTIVITY,
        sourceId: activity.id,
        name: activity.name,
        type: activity.type,
        amount: discount,
        baseAmount: totalAmount,
        typeKey: activity.type,
        priority: Number(rules.priority ?? 100),
      });
    }

    // 2) 优惠券
    if (ctx.couponId) {
      const userCoupon = await this.userCouponRepo.findOne({
        where: { id: ctx.couponId, userId: ctx.userId, status: 'UNUSED' },
      });
      if (userCoupon) {
        const usable = await this.checkCouponUsable(userCoupon, totalAmount, ctx);
        if (usable) {
          const discount = this.couponDiscount(userCoupon, totalAmount);
          if (discount > 0) {
            candidates.push({
              source: DiscountSource.COUPON,
              sourceId: userCoupon.couponId,
              name: userCoupon.name,
              type: userCoupon.type,
              amount: discount,
              baseAmount: totalAmount,
              typeKey: userCoupon.type,
              priority: 10,
              userCouponId: userCoupon.id,
            });
          }
        }
      }
    }

    return candidates;
  }

  /**
   * 策略裁决（文档 17.3）。
   *
   * 按 groupName 分组，组内按对应规则裁决：
   * - EXCLUSIVE：取力度最大者
   * - PRIORITY：先按优先级取最高档，同优先级取力度最大者
   * - STACKABLE：全部保留，按优先级升序应用
   *
   * 不同组之间的优惠可叠加；未命中任何规则的候选进入默认组，
   * 默认组按 EXCLUSIVE 处理（活动与券取力度最大者），避免重复让利。
   */
  private resolveByPolicy(
    candidates: DiscountCandidate[],
    rules: DiscountStackRule[],
  ): DiscountCandidate[] {
    if (!candidates.length) return [];

    // 命中规则的索引：typeKey -> rule
    const ruleByType = new Map<string, DiscountStackRule>();
    for (const rule of rules) {
      const types = rule.groupTypes ? JSON.parse(rule.groupTypes) : [];
      for (const t of types) ruleByType.set(t, rule);
    }

    // 分组
    const groups = new Map<string, DiscountCandidate[]>();
    for (const c of candidates) {
      const rule = ruleByType.get(c.typeKey);
      const groupName = rule?.groupName ?? 'DEFAULT';
      if (!groups.has(groupName)) groups.set(groupName, []);
      groups.get(groupName)!.push(c);
    }

    const selected: DiscountCandidate[] = [];
    for (const [, group] of groups) {
      const rule = ruleByType.get(group[0].typeKey);
      const policy = rule?.policy ?? DiscountStackPolicy.EXCLUSIVE;

      if (policy === DiscountStackPolicy.STACKABLE) {
        // 全部保留，按优先级升序（数值小者优先），同优先级按力度大者优先
        selected.push(
          ...group.sort((a, b) => {
            if (a.priority !== b.priority) return a.priority - b.priority;
            return b.amount - a.amount;
          }),
        );
        continue;
      }

      if (policy === DiscountStackPolicy.PRIORITY) {
        // 取优先级最高的一档；同优先级取力度最大者
        const best = group.reduce((acc, cur) => {
          if (cur.priority < acc.priority) return cur;
          if (cur.priority === acc.priority && cur.amount > acc.amount) return cur;
          return acc;
        });
        selected.push(best);
        continue;
      }

      // EXCLUSIVE：取力度最大者
      const best = group.reduce((acc, cur) =>
        cur.amount > acc.amount ? cur : acc,
      );
      selected.push(best);
    }

    // 跨组之间：按优先级升序应用，保证结果可复现
    return selected.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return b.amount - a.amount;
    });
  }

  private async activeStackRules(tenantId: string): Promise<DiscountStackRule[]> {
    return this.stackRuleRepo.find({
      where: { tenantId, status: 'ACTIVE' },
      order: { priority: 'ASC' },
    });
  }

  private applyActivity(
    activity: Promotion,
    ctx: DiscountContext,
    totalAmount: number,
    memberLevel: number,
    totalQuantity: number,
  ): number {
    if (totalAmount < Number(activity.thresholdAmount)) return 0;

    const rules = activity.rules ? JSON.parse(activity.rules) : {};
    // 会员价：要求达到最低会员等级
    if (activity.type === 'MEMBER_PRICE') {
      const minLevel = Number(rules.minLevel ?? 1);
      if (memberLevel < minLevel) return 0;
      return subMoney(totalAmount, rateMoney(totalAmount, activity.discountRate));
    }

    // 批量折扣：按件数阶梯命中，取满足条件的最高档折扣
    if (activity.type === 'BATCH_DISCOUNT') {
      const tiers: Array<{ minQuantity: number; discountRate: number }> =
        Array.isArray(rules.tiers) ? rules.tiers : [];
      if (!tiers.length) {
        return subMoney(
          totalAmount,
          rateMoney(totalAmount, activity.discountRate),
        );
      }
      const matched = tiers
        .filter((t) => totalQuantity >= Number(t.minQuantity))
        .sort((a, b) => Number(b.minQuantity) - Number(a.minQuantity));
      if (!matched.length) return 0;
      const rate = Number(matched[0].discountRate);
      return subMoney(totalAmount, rateMoney(totalAmount, rate));
    }

    const scope = activity.scope ? JSON.parse(activity.scope) : null;
    if (scope?.categoryIds?.length) {
      const matched = ctx.items.some((i) =>
        scope.categoryIds.includes(i.categoryId ?? ''),
      );
      if (!matched) return 0;
    }
    if (scope?.merchantIds?.length) {
      const matched = ctx.items.some((i) =>
        scope.merchantIds.includes(i.merchantId ?? ''),
      );
      if (!matched) return 0;
    }

    switch (activity.type) {
      case 'FULL_REDUCTION':
        return Math.min(
          Number(activity.reductionAmount),
          totalAmount,
        );
      case 'LIMITED_TIME':
        return Math.min(
          Number(activity.reductionAmount),
          totalAmount,
        );
      default:
        return 0;
    }
  }

  private async activeActivities(tenantId: string): Promise<Promotion[]> {
    const now = new Date();
    const list = await this.promotionRepo.find({
      where: { tenantId, status: 'ACTIVE' },
    });
    return list.filter((p) => {
      if (p.startAt && p.startAt.getTime() > now.getTime()) return false;
      if (p.endAt && p.endAt.getTime() < now.getTime()) return false;
      return true;
    });
  }

  private async checkCouponUsable(
    userCoupon: UserCoupon,
    amount: number,
    ctx: DiscountContext,
  ): Promise<boolean> {
    if (userCoupon.expireAt && userCoupon.expireAt.getTime() < Date.now()) {
      return false;
    }
    if (amount < Number(userCoupon.thresholdAmount)) return false;

    const coupon = await this.couponRepo.findOne({
      where: { id: userCoupon.couponId },
    });
    if (!coupon || coupon.status !== 'ACTIVE') return false;

    if (coupon.categoryIds) {
      const allowed = JSON.parse(coupon.categoryIds) as string[];
      if (allowed.length) {
        const matched = ctx.items.some((i) =>
          allowed.includes(i.categoryId ?? ''),
        );
        if (!matched) return false;
      }
    }
    if (coupon.merchantIds) {
      const allowed = JSON.parse(coupon.merchantIds) as string[];
      if (allowed.length) {
        const matched = ctx.items.some((i) =>
          allowed.includes(i.merchantId ?? ''),
        );
        if (!matched) return false;
      }
    }
    return true;
  }

  private couponDiscount(userCoupon: UserCoupon, amount: number): number {
    let discount = 0;
    switch (userCoupon.type) {
      case 'FULL_REDUCTION':
      case 'FIXED':
        discount = Math.min(Number(userCoupon.amount), amount);
        break;
      case 'DISCOUNT':
        discount = subMoney(amount, rateMoney(amount, userCoupon.discountRate));
        break;
      default:
        discount = 0;
    }
    return Math.max(0, discount);
  }

  // ------------------------------------------------------------ 优惠券管理

  async createCoupon(dto: {
    tenantId: string;
    name: string;
    type: string;
    amount?: number;
    discountRate?: number;
    thresholdAmount?: number;
    totalQuantity: number;
    startAt?: Date;
    endAt?: Date;
    categoryIds?: string[];
  }): Promise<Coupon> {
    return this.couponRepo.save(
      this.couponRepo.create({
        tenantId: dto.tenantId,
        name: dto.name,
        type: dto.type,
        amount: String(dto.amount ?? 0),
        discountRate: dto.discountRate ?? 100,
        thresholdAmount: String(dto.thresholdAmount ?? 0),
        totalQuantity: dto.totalQuantity,
        startAt: dto.startAt ?? null,
        endAt: dto.endAt ?? null,
        categoryIds: dto.categoryIds ? JSON.stringify(dto.categoryIds) : null,
        status: 'ACTIVE',
      }),
    );
  }

  /** 领券 */
  async claimCoupon(
    tenantId: string,
    userId: string,
    couponId: string,
  ): Promise<UserCoupon> {
    const coupon = await this.couponRepo.findOne({ where: { id: couponId } });
    if (!coupon || coupon.status !== 'ACTIVE') {
      throw new Error('优惠券不存在或已停止发放');
    }
    if (coupon.totalQuantity > 0 && coupon.issuedQuantity >= coupon.totalQuantity) {
      throw new Error('优惠券已领完');
    }
    const existing = await this.userCouponRepo.findOne({
      where: { couponId, userId, status: In(['UNUSED', 'LOCKED', 'USED']) },
    });
    if (existing) throw new Error('不可重复领取同一张券');

    const userCoupon = await this.userCouponRepo.save(
      this.userCouponRepo.create({
        tenantId,
        userId,
        couponId,
        name: coupon.name,
        type: coupon.type,
        amount: coupon.amount,
        discountRate: coupon.discountRate,
        thresholdAmount: coupon.thresholdAmount,
        status: 'UNUSED',
        expireAt: coupon.endAt ?? null,
      }),
    );
    coupon.issuedQuantity += 1;
    await this.couponRepo.save(coupon);
    return userCoupon;
  }

  /** 核销（支付成功后调用） */
  async useCoupon(userCouponId: string, orderId: string): Promise<void> {
    const userCoupon = await this.userCouponRepo.findOne({
      where: { id: userCouponId },
    });
    if (!userCoupon) return;
    if (userCoupon.status !== 'UNUSED' && userCoupon.status !== 'LOCKED') {
      throw new Error('优惠券状态不允许核销');
    }
    userCoupon.status = 'USED';
    userCoupon.usedAt = new Date();
    userCoupon.orderId = orderId;
    await this.userCouponRepo.save(userCoupon);

    const coupon = await this.couponRepo.findOne({
      where: { id: userCoupon.couponId },
    });
    if (coupon) {
      coupon.usedQuantity += 1;
      await this.couponRepo.save(coupon);
    }
  }

  /**
   * 下单锁定优惠券：UNUSED -> LOCKED，并绑定订单。
   * 生命周期：下单锁定 → 支付核销(USED) / 取消·关单释放(UNUSED)。
   */
  async lockCoupon(userCouponId: string, orderId: string): Promise<void> {
    const userCoupon = await this.userCouponRepo.findOne({
      where: { id: userCouponId },
    });
    if (!userCoupon) return;
    if (userCoupon.status !== 'UNUSED') {
      throw new Error('优惠券已被锁定或已使用，无法再次锁定');
    }
    userCoupon.status = 'LOCKED';
    userCoupon.orderId = orderId;
    await this.userCouponRepo.save(userCoupon);
  }

  /** 按订单核销优惠券（支付成功时调用） */
  async useCouponByOrder(orderId: string): Promise<void> {
    const userCoupon = await this.userCouponRepo.findOne({
      where: { orderId, status: 'LOCKED' },
    });
    if (!userCoupon) return;
    await this.useCoupon(userCoupon.id, orderId);
  }

  /** 按订单释放优惠券（取消/超时关单时调用） */
  async releaseCouponByOrder(orderId: string): Promise<void> {
    const userCoupon = await this.userCouponRepo.findOne({
      where: { orderId, status: 'LOCKED' },
    });
    if (!userCoupon) return;
    await this.releaseCoupon(userCoupon.id);
  }

  /**
   * 释放优惠券（订单取消/超时关单）。
   * 幂等：仅 LOCKED 可释放，重复调用不产生副作用。
   */
  async releaseCoupon(userCouponId: string): Promise<void> {
    const userCoupon = await this.userCouponRepo.findOne({
      where: { id: userCouponId },
    });
    if (!userCoupon || userCoupon.status !== 'LOCKED') return;
    userCoupon.status = 'UNUSED';
    userCoupon.orderId = null;
    await this.userCouponRepo.save(userCoupon);
  }

  /**
   * 核销回滚（文档 17.4）：售后退款完成时按需退还优惠券。
   * 仅核销状态下可退还，退还后回到 UNUSED 并解除订单绑定；
   * 模板已核销量同步回退。重复调用幂等。
   */
  async rollbackCoupon(userCouponId: string): Promise<boolean> {
    const userCoupon = await this.userCouponRepo.findOne({
      where: { id: userCouponId },
    });
    if (!userCoupon) return false;
    if (userCoupon.status !== 'USED') {
      // 非核销状态无需回滚，视为已处理
      return false;
    }

    userCoupon.status = 'UNUSED';
    userCoupon.usedAt = null;
    userCoupon.orderId = null;
    await this.userCouponRepo.save(userCoupon);

    const coupon = await this.couponRepo.findOne({
      where: { id: userCoupon.couponId },
    });
    if (coupon && coupon.usedQuantity > 0) {
      coupon.usedQuantity -= 1;
      await this.couponRepo.save(coupon);
    }
    this.logger.log(`优惠券已退还: ${userCoupon.id}`);
    return true;
  }

  /** 按订单退还优惠券（售后退款完成时调用） */
  async rollbackCouponByOrder(orderId: string): Promise<boolean> {
    const userCoupon = await this.userCouponRepo.findOne({
      where: { orderId, status: 'USED' },
    });
    if (!userCoupon) return false;
    return this.rollbackCoupon(userCoupon.id);
  }

  async listUserCoupons(
    tenantId: string,
    userId: string,
    status?: string,
  ): Promise<UserCoupon[]> {
    const qb = this.userCouponRepo
      .createQueryBuilder('uc')
      .where('uc.tenantId = :tenantId', { tenantId })
      .andWhere('uc.userId = :userId', { userId });
    if (status) qb.andWhere('uc.status = :status', { status });
    return qb.orderBy('uc.createdAt', 'DESC').getMany();
  }

  async listCoupons(tenantId: string): Promise<Coupon[]> {
    return this.couponRepo.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
  }

  async createPromotion(dto: {
    tenantId: string;
    name: string;
    type: string;
    thresholdAmount?: number;
    reductionAmount?: number;
    discountRate?: number;
    startAt?: Date;
    endAt?: Date;
    rules?: any;
    scope?: any;
  }): Promise<Promotion> {
    return this.promotionRepo.save(
      this.promotionRepo.create({
        tenantId: dto.tenantId,
        name: dto.name,
        type: dto.type,
        thresholdAmount: String(dto.thresholdAmount ?? 0),
        reductionAmount: String(dto.reductionAmount ?? 0),
        discountRate: dto.discountRate ?? 100,
        startAt: dto.startAt ?? null,
        endAt: dto.endAt ?? null,
        rules: dto.rules ? JSON.stringify(dto.rules) : null,
        scope: dto.scope ? JSON.stringify(dto.scope) : null,
        status: 'ACTIVE',
      }),
    );
  }

  async listPromotions(tenantId: string): Promise<Promotion[]> {
    return this.promotionRepo.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
  }

  // ------------------------------------------------------------ 叠加规则管理

  async createStackRule(dto: {
    tenantId: string;
    name: string;
    policy: DiscountStackPolicy;
    groupTypes: string[];
    groupName?: string;
    priority?: number;
  }): Promise<DiscountStackRule> {
    return this.stackRuleRepo.save(
      this.stackRuleRepo.create({
        tenantId: dto.tenantId,
        name: dto.name,
        policy: dto.policy,
        groupTypes: JSON.stringify(dto.groupTypes ?? []),
        groupName: dto.groupName ?? 'DEFAULT',
        priority: dto.priority ?? 100,
        status: 'ACTIVE',
      }),
    );
  }

  async listStackRules(tenantId: string): Promise<DiscountStackRule[]> {
    return this.stackRuleRepo.find({
      where: { tenantId },
      order: { priority: 'ASC' },
    });
  }

  async updateStackRule(
    id: string,
    dto: Partial<{
      name: string;
      policy: DiscountStackPolicy;
      groupTypes: string[];
      groupName: string;
      priority: number;
      status: string;
    }>,
  ): Promise<DiscountStackRule> {
    const rule = await this.stackRuleRepo.findOne({ where: { id } });
    if (!rule) throw new Error('叠加规则不存在');
    if (dto.name !== undefined) rule.name = dto.name;
    if (dto.policy !== undefined) rule.policy = dto.policy;
    if (dto.groupTypes !== undefined) {
      rule.groupTypes = JSON.stringify(dto.groupTypes);
    }
    if (dto.groupName !== undefined) rule.groupName = dto.groupName;
    if (dto.priority !== undefined) rule.priority = dto.priority;
    if (dto.status !== undefined) rule.status = dto.status;
    return this.stackRuleRepo.save(rule);
  }
}
