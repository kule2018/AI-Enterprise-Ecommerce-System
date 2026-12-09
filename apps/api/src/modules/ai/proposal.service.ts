import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Proposal } from '../../database/entities/ai.proposal.entity';
import {
  ProposalRiskLevel,
  ProposalStatus,
  ProposalType,
} from '../../common/constants/enums';
import { generateBizNo, generateId } from '../../common/utils/id';
import { generateOneTimeTicket } from '../../common/utils/crypto';
import { AuditService } from '../audit/audit.service';
import { CartService } from '../cart/cart.service';
import { OrderService } from '../order/order.service';
import { PromotionService } from '../promotion/promotion.service';
import { PaymentService } from '../payment/payment.service';
import { AfterSaleService } from '../aftersale/aftersale.service';
import { RiskService } from '../risk/risk.service';
import { IdempotencyService } from '../../common/modules/idempotency/idempotency.service';

/**
 * AI 提案服务（文档 10.1 / 落地约束 #5）：
 * Agent 写操作必须生成提案，用户确认后由业务链路以幂等方式执行。
 */
@Injectable()
export class ProposalService {
  private readonly logger = new Logger(ProposalService.name);
  /** 提案有效期（分钟） */
  private readonly expireMinutes = 15;

  constructor(
    @InjectRepository(Proposal)
    private readonly proposalRepo: Repository<Proposal>,
    private readonly auditService: AuditService,
    private readonly cartService: CartService,
    private readonly orderService: OrderService,
    private readonly promotionService: PromotionService,
    private readonly paymentService: PaymentService,
    private readonly afterSaleService: AfterSaleService,
    private readonly riskService: RiskService,
    private readonly idempotency: IdempotencyService,
  ) {}

  /** 创建提案（Agent 侧调用） */
  async create(params: {
    tenantId: string;
    userId: string;
    sessionId: string;
    type: ProposalType;
    payload: any;
    summary?: string;
    riskLevel?: ProposalRiskLevel;
    traceId?: string;
  }): Promise<Proposal> {
    const baseRiskLevel =
      params.riskLevel ?? this.assessRisk(params.type, params.payload);

    // 风控预评估（文档 10.1 风控红线不可越过 / 10.7 可观测）
    const riskDetail = await this.evaluateRisk(
      params.tenantId,
      params.userId,
      params.type,
      params.payload,
    );
    const riskLevel = this.mergeRiskLevel(baseRiskLevel, riskDetail);

    const proposal = await this.proposalRepo.save(
      this.proposalRepo.create({
        proposalNo: generateBizNo('PRP'),
        tenantId: params.tenantId,
        userId: params.userId,
        sessionId: params.sessionId,
        type: params.type,
        status: ProposalStatus.PENDING,
        riskLevel,
        payload: JSON.stringify(params.payload ?? {}),
        summary: params.summary ?? this.buildSummary(params.type, params.payload),
        oneTimeTicket: generateOneTimeTicket(),
        expiresAt: new Date(Date.now() + this.expireMinutes * 60 * 1000),
        traceId: params.traceId ?? null,
        riskDetail: riskDetail ? JSON.stringify(riskDetail) : null,
      }),
    );

    await this.auditService.record({
      tenantId: params.tenantId,
      userId: params.userId,
      module: 'ai',
      action: 'proposal.create',
      targetType: 'Proposal',
      targetId: proposal.id,
      message: `创建 ${params.type} 提案`,
      detail: { proposalNo: proposal.proposalNo, riskLevel },
      traceId: params.traceId ?? undefined,
    });

    return proposal;
  }

  /** 提案级风控评估：仅对涉及资金/订单的提案执行 */
  private async evaluateRisk(
    tenantId: string,
    userId: string,
    type: ProposalType,
    payload: any,
  ): Promise<{
    decision: string;
    riskScore: number;
    hitRules: string[];
    riskType: string;
  } | null> {
    if (
      type !== ProposalType.SUBMIT_ORDER &&
      type !== ProposalType.APPLY_REFUND &&
      type !== ProposalType.CANCEL_ORDER
    ) {
      return null;
    }
    const amount =
      type === ProposalType.APPLY_REFUND
        ? (payload?.amount ?? 0)
        : (payload?.items ?? []).reduce(
            (sum: number, i: any) => sum + (i.price ?? 0) * (i.quantity ?? 0),
            0,
          );
    return this.riskService.evaluate({ tenantId, userId, amount });
  }

  /** 合并提案固有风险等级与风控结论，取更高者 */
  private mergeRiskLevel(
    base: ProposalRiskLevel,
    risk: { decision: string; riskScore: number } | null,
  ): ProposalRiskLevel {
    if (!risk) return base;
    if (risk.decision === 'BLOCK' || risk.riskScore >= 85) {
      return ProposalRiskLevel.HIGH;
    }
    if (risk.decision === 'REVIEW' || risk.riskScore >= 60) {
      return base === ProposalRiskLevel.HIGH
        ? ProposalRiskLevel.HIGH
        : ProposalRiskLevel.MEDIUM;
    }
    return base;
  }

  /** 风险评估（价格护栏 / 风控红线） */
  private assessRisk(type: ProposalType, payload: any): ProposalRiskLevel {
    switch (type) {
      case ProposalType.ADD_TO_CART:
        return ProposalRiskLevel.LOW;
      case ProposalType.CLAIM_COUPON:
        return ProposalRiskLevel.LOW;
      case ProposalType.SUBMIT_ORDER: {
        const total = (payload?.items ?? []).reduce(
          (sum: number, i: any) => sum + (i.price ?? 0) * (i.quantity ?? 0),
          0,
        );
        if (total >= 100000) return ProposalRiskLevel.HIGH;
        if (total >= 10000) return ProposalRiskLevel.MEDIUM;
        return ProposalRiskLevel.LOW;
      }
      case ProposalType.APPLY_REFUND:
        return ProposalRiskLevel.MEDIUM;
      case ProposalType.CANCEL_ORDER:
        return ProposalRiskLevel.MEDIUM;
      case ProposalType.UPDATE_ADDRESS:
        return ProposalRiskLevel.LOW;
      default:
        return ProposalRiskLevel.LOW;
    }
  }

  private buildSummary(type: ProposalType, payload: any): string {
    switch (type) {
      case ProposalType.ADD_TO_CART: {
        const items = payload?.items ?? [];
        const total = items.reduce(
          (sum: number, i: any) => sum + (i.price ?? 0) * (i.quantity ?? 0),
          0,
        );
        return `将 ${items.length} 件商品加入购物车，预计金额 ¥${(total / 100).toFixed(2)}`;
      }
      case ProposalType.CLAIM_COUPON:
        return `领取优惠券「${payload?.name ?? payload?.couponName ?? ''}」`;
      case ProposalType.SUBMIT_ORDER: {
        const items = payload?.items ?? [];
        const total = items.reduce(
          (sum: number, i: any) => sum + (i.price ?? 0) * (i.quantity ?? 0),
          0,
        );
        return `提交订单，共 ${items.length} 件商品，预计支付 ¥${(total / 100).toFixed(2)}`;
      }
      case ProposalType.APPLY_REFUND:
        return `申请退款 ¥${((payload?.amount ?? 0) / 100).toFixed(2)}`;
      case ProposalType.CANCEL_ORDER:
        return `取消订单 ${payload?.orderNo ?? payload?.orderId ?? ''}`;
      case ProposalType.UPDATE_ADDRESS:
        return `更新收货地址`;
      default:
        return '待确认操作';
    }
  }

  /** 查询提案 */
  async get(id: string, userId?: string): Promise<Proposal> {
    const proposal = await this.proposalRepo.findOne({ where: { id } });
    if (!proposal) throw new NotFoundException('提案不存在');
    if (userId && proposal.userId !== userId) {
      throw new NotFoundException('提案不存在');
    }
    return proposal;
  }

  async list(params: {
    tenantId: string;
    userId?: string;
    sessionId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.proposalRepo
      .createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.userId) {
      qb.andWhere('p.userId = :userId', { userId: params.userId });
    }
    if (params.sessionId) {
      qb.andWhere('p.sessionId = :sessionId', { sessionId: params.sessionId });
    }
    if (params.status) {
      qb.andWhere('p.status = :status', { status: params.status });
    }
    const [list, total] = await qb
      .orderBy('p.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list: list.map((p) => this.toDto(p)), total };
  }

  /**
   * 确认提案 -> 走业务链路幂等执行。
   * 必须携带一次性票据，防止越权确认与 CSRF。
   */
  async confirm(
    id: string,
    userId: string,
    oneTimeTicket: string,
  ): Promise<{ proposal: any; result: any }> {
    const proposal = await this.get(id, userId);

    if (proposal.status === ProposalStatus.EXECUTED) {
      return {
        proposal: this.toDto(proposal),
        result: proposal.result ? JSON.parse(proposal.result) : null,
      };
    }
    if (
      proposal.status !== ProposalStatus.PENDING &&
      proposal.status !== ProposalStatus.APPROVED
    ) {
      throw new BadRequestException(
        `提案状态不允许确认: ${proposal.status}`,
      );
    }
    if (proposal.oneTimeTicket !== oneTimeTicket) {
      throw new ForbiddenException('提案确认票据无效');
    }
    if (proposal.expiresAt && proposal.expiresAt.getTime() < Date.now()) {
      proposal.status = ProposalStatus.EXPIRED;
      await this.proposalRepo.save(proposal);
      throw new BadRequestException('提案已过期，请重新发起');
    }

    const payload = JSON.parse(proposal.payload);

    // 审批闸门：高风险提案必须先经人工审批（文档 10.1 审批流不可越过）
    if (
      proposal.status === ProposalStatus.PENDING &&
      proposal.riskLevel === ProposalRiskLevel.HIGH
    ) {
      const risk = await this.evaluateRisk(
        proposal.tenantId,
        proposal.userId,
        proposal.type,
        payload,
      );
      if (risk && risk.decision !== 'ALLOW') {
        proposal.riskDetail = JSON.stringify(risk);
        proposal.status =
          risk.decision === 'BLOCK'
            ? ProposalStatus.REJECTED
            : ProposalStatus.PENDING_APPROVAL;
        proposal.rejectReason =
          risk.decision === 'BLOCK'
            ? `风控拦截：${risk.hitRules.join('；')}`
            : `待人工审批：${risk.hitRules.join('；')}`;
        await this.proposalRepo.save(proposal);

        await this.riskService.record({
          tenantId: proposal.tenantId,
          userId: proposal.userId,
          riskType: risk.riskType,
          riskScore: risk.riskScore,
          hitRules: risk.hitRules,
          decision: risk.decision,
          detail: { proposalNo: proposal.proposalNo },
        });

        throw new BadRequestException(proposal.rejectReason);
      }
    }
    const scope = `proposal:${proposal.id}`;
    const fresh = await this.idempotency.begin(scope, 'execute');
    if (!fresh) {
      const existing = await this.get(id, userId);
      return {
        proposal: this.toDto(existing),
        result: existing.result ? JSON.parse(existing.result) : null,
      };
    }

    try {
      const result = await this.execute(proposal, payload, userId);
      proposal.status = ProposalStatus.EXECUTED;
      proposal.confirmedAt = new Date();
      proposal.executedBy = userId;
      proposal.result = JSON.stringify(result ?? {});
      await this.proposalRepo.save(proposal);
      await this.idempotency.complete(scope, 'execute', result);

      await this.auditService.record({
        tenantId: proposal.tenantId,
        userId,
        module: 'ai',
        action: 'proposal.confirm',
        targetType: 'Proposal',
        targetId: proposal.id,
        message: `执行提案 ${proposal.proposalNo}`,
        detail: { type: proposal.type, result },
        traceId: proposal.traceId ?? undefined,
      });

      return { proposal: this.toDto(proposal), result };
    } catch (e) {
      await this.idempotency.release(scope, 'execute');
      proposal.status = ProposalStatus.FAILED;
      proposal.rejectReason = (e as Error).message;
      await this.proposalRepo.save(proposal);
      throw e;
    }
  }

  /** 拒绝提案 */
  async reject(id: string, userId: string, reason?: string): Promise<Proposal> {
    const proposal = await this.get(id, userId);
    if (proposal.status !== ProposalStatus.PENDING) {
      throw new BadRequestException('提案状态不允许拒绝');
    }
    proposal.status = ProposalStatus.REJECTED;
    proposal.rejectReason = reason ?? '用户拒绝';
    await this.proposalRepo.save(proposal);
    return proposal;
  }

  /**
   * 审批提案（高风险提案的人工闸门，文档 10.1）。
   * 审批通过后状态变为 APPROVED，用户再次确认即可执行。
   */
  async approve(
    id: string,
    approverId: string,
    approved: boolean,
    remark?: string,
  ): Promise<Proposal> {
    const proposal = await this.get(id);
    if (proposal.status !== ProposalStatus.PENDING_APPROVAL) {
      throw new BadRequestException(
        `提案状态不允许审批: ${proposal.status}`,
      );
    }
    proposal.approverId = approverId;
    proposal.approvedAt = new Date();
    proposal.approvalRemark = remark ?? null;
    proposal.status = approved
      ? ProposalStatus.APPROVED
      : ProposalStatus.REJECTED;
    if (!approved) {
      proposal.rejectReason = remark ?? '审批驳回';
    }
    await this.proposalRepo.save(proposal);

    await this.auditService.record({
      tenantId: proposal.tenantId,
      userId: approverId,
      module: 'ai',
      action: approved ? 'proposal.approve' : 'proposal.reject',
      targetType: 'Proposal',
      targetId: proposal.id,
      message: `${approved ? '审批通过' : '审批驳回'}提案 ${proposal.proposalNo}`,
      detail: { remark, riskLevel: proposal.riskLevel },
      traceId: proposal.traceId ?? undefined,
    });

    return proposal;
  }

  /** 执行提案对应的业务动作（幂等） */
  private async execute(
    proposal: Proposal,
    payload: any,
    userId: string,
  ): Promise<any> {
    switch (proposal.type) {
      case ProposalType.ADD_TO_CART: {
        const items = payload?.items ?? [];
        for (const item of items) {
          await this.cartService.addItem(
            userId,
            item.skuId,
            item.quantity ?? 1,
            true,
          );
        }
        return { addedCount: items.length };
      }

      case ProposalType.CLAIM_COUPON: {
        const coupon = await this.promotionService.claimCoupon(
          proposal.tenantId,
          userId,
          payload?.couponId,
        );
        return { userCouponId: coupon.id, name: coupon.name };
      }

      case ProposalType.SUBMIT_ORDER: {
        const items = (payload?.items ?? []).map((i: any) => ({
          skuId: i.skuId,
          quantity: i.quantity ?? 1,
        }));
        const order = await this.orderService.createOrder({
          userId,
          tenantId: proposal.tenantId,
          items,
          addressId: payload?.addressId,
          couponId: payload?.couponId,
          orderType: payload?.orderType,
          idempotencyKey: `proposal:${proposal.id}`,
          source: 'AI_AGENT',
        });
        return { orderId: order.id, orderNo: order.orderNo, payAmount: order.payAmount };
      }

      case ProposalType.APPLY_REFUND: {
        const refund = await this.paymentService.applyRefund({
          orderId: payload?.orderId,
          userId,
          amount: payload?.amount,
          reason: payload?.reason,
        });
        return { refundId: refund.id, refundNo: refund.refundNo };
      }

      case ProposalType.CANCEL_ORDER: {
        const order = await this.orderService.cancelOrder(
          payload?.orderId,
          userId,
          payload?.reason ?? 'AI 助手取消',
          'USER',
        );
        return { orderId: order.id, status: order.status };
      }

      default:
        throw new BadRequestException(
          `不支持的提案类型: ${proposal.type}`,
        );
    }
  }

  private toDto(proposal: Proposal) {
    return {
      id: proposal.id,
      proposalNo: proposal.proposalNo,
      type: proposal.type,
      status: proposal.status,
      riskLevel: proposal.riskLevel,
      summary: proposal.summary,
      payload: JSON.parse(proposal.payload),
      sessionId: proposal.sessionId,
      expiresAt: proposal.expiresAt,
      confirmedAt: proposal.confirmedAt,
      result: proposal.result ? JSON.parse(proposal.result) : null,
      rejectReason: proposal.rejectReason,
      riskDetail: proposal.riskDetail ? JSON.parse(proposal.riskDetail) : null,
      approverId: proposal.approverId,
      approvedAt: proposal.approvedAt,
      approvalRemark: proposal.approvalRemark,
      oneTimeTicket: proposal.oneTimeTicket,
      createdAt: proposal.createdAt,
    };
  }
}
