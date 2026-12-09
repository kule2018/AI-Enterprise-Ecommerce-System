import { PaymentChannelType } from '../../common/constants/enums';

export interface PayRequest {
  paymentNo: string;
  orderNo: string;
  orderId: string;
  userId: string;
  amount: number;
  subject: string;
  /** 授信/账期场景的额度信息 */
  creditLimit?: number;
  creditUsed?: number;
  /** 账户余额（分），余额支付场景使用 */
  balance?: number;
  /** 账期天数，账期支付场景使用 */
  periodDays?: number;
  callbackUrl?: string;
}

export interface PayResult {
  success: boolean;
  /** 渠道支付凭证，前端用于唤起支付 */
  payload: Record<string, any>;
  channelTradeNo?: string;
  message?: string;
}

export interface RefundRequest {
  refundNo: string;
  paymentNo: string;
  channelTradeNo?: string;
  amount: number;
  reason?: string;
}

export interface RefundResult {
  success: boolean;
  channelRefundNo?: string;
  message?: string;
}

export interface CallbackResult {
  verified: boolean;
  channelTradeNo: string;
  amount: number;
  success: boolean;
  message?: string;
  raw?: any;
}

/**
 * 第三方支付接口抽象（文档 7.2）。
 * 各渠道（微信、支付宝、授信、账期）实现适配器，策略路由。
 */
export interface PaymentChannel {
  readonly type: PaymentChannelType;
  pay(request: PayRequest): Promise<PayResult>;
  query(paymentNo: string): Promise<PayResult>;
  refund(request: RefundRequest): Promise<RefundResult>;
  parseCallback(raw: any): CallbackResult;
  verifySign(raw: any): boolean;
}
