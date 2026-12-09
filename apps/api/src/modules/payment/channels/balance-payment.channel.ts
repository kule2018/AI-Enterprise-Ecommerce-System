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
 * 余额支付渠道（文档 7.2）。
 * 扣减用户账户余额，余额不足直接拒绝；退款时由业务侧回补余额。
 */
@Injectable()
export class BalancePaymentChannel implements PaymentChannel {
  readonly type = PaymentChannelType.BALANCE;

  async pay(request: PayRequest): Promise<PayResult> {
    const balance = request.balance ?? 0;
    if (request.amount > balance) {
      return {
        success: false,
        payload: {
          channel: this.type,
          paymentNo: request.paymentNo,
          balance: balance / 100,
        },
        message: `账户余额不足，可用 ${(balance / 100).toFixed(2)}，需付 ${(request.amount / 100).toFixed(2)}`,
      };
    }
    return {
      success: true,
      channelTradeNo: `BAL${Date.now().toString(36).toUpperCase()}`,
      payload: {
        channel: this.type,
        paymentNo: request.paymentNo,
        amount: request.amount,
        balanceAfter: balance - request.amount,
        message: '余额支付成功',
      },
    };
  }

  async query(paymentNo: string): Promise<PayResult> {
    return { success: false, payload: { paymentNo } };
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    return {
      success: true,
      channelRefundNo: `BALRF${Date.now().toString(36).toUpperCase()}`,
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
    // 余额支付为内部链路，无渠道回调签名
    return true;
  }
}
