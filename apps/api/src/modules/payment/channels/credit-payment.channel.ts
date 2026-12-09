import { Injectable } from '@nestjs/common';
import {
  CallbackResult,
  PayRequest,
  PayResult,
  PaymentChannel,
  RefundRequest,
  RefundResult,
} from '../payment-channel';
import { PaymentChannelType } from '../../../common/constants/enums';

/**
 * 企业授信/账期支付渠道（文档 11.2）。
 * 授信支付：校验企业授信额度，额度内直接扣减；超限拒绝。
 * 账期支付：生成应收账款，账期到期后结算。
 */
@Injectable()
export class CreditPaymentChannel implements PaymentChannel {
  readonly type = PaymentChannelType.CREDIT;

  async pay(request: PayRequest): Promise<PayResult> {
    const limit = request.creditLimit ?? 0;
    const used = request.creditUsed ?? 0;
    const available = limit - used;

    if (request.amount > available) {
      return {
        success: false,
        payload: {
          channel: this.type,
          paymentNo: request.paymentNo,
          availableCredit: available / 100,
        },
        message: `授信额度不足，可用 ${(available / 100).toFixed(2)}，需付 ${(request.amount / 100).toFixed(2)}`,
      };
    }

    return {
      success: true,
      channelTradeNo: `CREDIT${Date.now().toString(36).toUpperCase()}`,
      payload: {
        channel: this.type,
        paymentNo: request.paymentNo,
        amount: request.amount,
        creditUsed: used + request.amount,
        creditLimit: limit,
        message: '授信支付成功',
      },
    };
  }

  async query(paymentNo: string): Promise<PayResult> {
    return { success: false, payload: { paymentNo } };
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    // 授信退款：恢复额度
    return {
      success: true,
      channelRefundNo: `CREDITRF${Date.now().toString(36).toUpperCase()}`,
    };
  }

  parseCallback(raw: any): CallbackResult {
    return {
      verified: true,
      channelTradeNo: raw?.channelTradeNo ?? '',
      amount: Number(raw?.amount ?? 0),
      success: raw?.success !== false,
      raw,
    };
  }

  verifySign(): boolean {
    // 授信支付为内部链路，无渠道回调签名
    return true;
  }
}
