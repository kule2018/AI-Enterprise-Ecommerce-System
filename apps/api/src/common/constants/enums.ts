/**
 * 全局枚举与状态机常量。
 * 领域常量集中在此处，保证状态流转的唯一事实源。
 */

export enum OrderStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  PAID = 'PAID',
  PENDING_FULFILLMENT = 'PENDING_FULFILLMENT',
  FULFILLED = 'FULFILLED',
  SHIPPED = 'SHIPPED',
  RECEIVED = 'RECEIVED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  CLOSED = 'CLOSED',
  REFUNDING = 'REFUNDING',
  REFUNDED = 'REFUNDED',
}

export enum OrderType {
  B2C = 'B2C',
  B2B = 'B2B',
  B2B2C = 'B2B2C',
  S2B2C = 'S2B2C',
}

export enum OrderStatusFlow {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  PAID = 'PAID',
  PENDING_FULFILLMENT = 'PENDING_FULFILLMENT',
  FULFILLED = 'FULFILLED',
  SHIPPED = 'SHIPPED',
  RECEIVED = 'RECEIVED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  CLOSED = 'CLOSED',
  REFUNDING = 'REFUNDING',
  REFUNDED = 'REFUNDED',
}

/** 订单状态机允许的流转边。非法流转一律拒绝。 */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.PENDING_PAYMENT]: [
    OrderStatus.PAID,
    OrderStatus.CANCELLED,
    OrderStatus.CLOSED,
  ],
  [OrderStatus.PAID]: [OrderStatus.PENDING_FULFILLMENT, OrderStatus.REFUNDING],
  [OrderStatus.PENDING_FULFILLMENT]: [
    OrderStatus.FULFILLED,
    OrderStatus.REFUNDING,
  ],
  [OrderStatus.FULFILLED]: [OrderStatus.SHIPPED, OrderStatus.REFUNDING],
  [OrderStatus.SHIPPED]: [OrderStatus.RECEIVED, OrderStatus.REFUNDING],
  [OrderStatus.RECEIVED]: [OrderStatus.COMPLETED, OrderStatus.REFUNDING],
  [OrderStatus.COMPLETED]: [OrderStatus.REFUNDING],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.CLOSED]: [],
  [OrderStatus.REFUNDING]: [OrderStatus.REFUNDED, OrderStatus.COMPLETED],
  [OrderStatus.REFUNDED]: [],
};

export enum PaymentStatus {
  PENDING = 'PENDING',
  PAYING = 'PAYING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
  CLOSED = 'CLOSED',
  PARTIAL_REFUNDED = 'PARTIAL_REFUNDED',
  REFUNDED = 'REFUNDED',
}

export enum PaymentChannelType {
  WECHAT = 'WECHAT',
  ALIPAY = 'ALIPAY',
  CREDIT = 'CREDIT',
  PERIOD = 'PERIOD',
  BALANCE = 'BALANCE',
  MOCK = 'MOCK',
}

export enum RefundStatus {
  APPLIED = 'APPLIED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  PROCESSING = 'PROCESSING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
}

export enum AfterSaleType {
  REFUND_ONLY = 'REFUND_ONLY',
  RETURN_REFUND = 'RETURN_REFUND',
  EXCHANGE = 'EXCHANGE',
}

/** 优惠叠加裁决策略（文档 17.3） */
export enum DiscountStackPolicy {
  /** 同类型优惠互斥，取优惠力度最大者 */
  EXCLUSIVE = 'EXCLUSIVE',
  /** 允许叠加，按固定顺序依次扣减 */
  STACKABLE = 'STACKABLE',
  /** 按优先级裁决，同优先级取力度最大者 */
  PRIORITY = 'PRIORITY',
}

/** 优惠来源类型 */
export enum DiscountSource {
  ACTIVITY = 'ACTIVITY',
  COUPON = 'COUPON',
}

/** 优惠明细快照（订单维度，可解释、可复现） */
export interface DiscountDetail {
  /** 来源：ACTIVITY / COUPON */
  source: DiscountSource;
  /** 来源标识：活动 id 或券模板 id */
  sourceId: string;
  /** 名称 */
  name: string;
  /** 优惠类型：FULL_REDUCTION / DISCOUNT / FIXED / MEMBER_PRICE 等 */
  type: string;
  /** 优惠金额（分） */
  amount: number;
  /** 命中的基础金额（分），即计算该优惠时的计价基数 */
  baseAmount: number;
  /** 优先级，数值越小越优先 */
  priority: number;
}

export enum StockChangeType {
  RESERVE = 'RESERVE',
  DEDUCT = 'DEDUCT',
  RESTORE = 'RESTORE',
  RELEASE = 'RELEASE',
  ADJUST = 'ADJUST',
}

export enum ProposalType {
  ADD_TO_CART = 'ADD_TO_CART',
  CLAIM_COUPON = 'CLAIM_COUPON',
  SUBMIT_ORDER = 'SUBMIT_ORDER',
  APPLY_REFUND = 'APPLY_REFUND',
  UPDATE_ADDRESS = 'UPDATE_ADDRESS',
  CANCEL_ORDER = 'CANCEL_ORDER',
}

export enum ProposalStatus {
  PENDING = 'PENDING',
  /** 高风险提案等待人工审批（审批流不可越过） */
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  APPROVED = 'APPROVED',
  CONFIRMED = 'CONFIRMED',
  EXECUTED = 'EXECUTED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
  FAILED = 'FAILED',
}

export enum ProposalRiskLevel {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
}

/** 数据权限范围（文档 4.2） */
export enum DataScope {
  /** 全部数据 */
  ALL = 'ALL',
  /** 本租户 */
  TENANT = 'TENANT',
  /** 本组织及下级 */
  ORG = 'ORG',
  /** 仅本人 */
  SELF = 'SELF',
}

export enum BusinessModel {
  B2C = 'B2C',
  B2B = 'B2B',
  B2B2C = 'B2B2C',
  S2B2C = 'S2B2C',
}

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  DISABLED = 'DISABLED',
  LOCKED = 'LOCKED',
}

export enum AuditResult {
  SUCCESS = 'SUCCESS',
  FAILURE = 'FAILURE',
}
