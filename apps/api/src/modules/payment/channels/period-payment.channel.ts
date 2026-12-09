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
 * 账期支付渠道（文档 7.2 / 11.2）。
 * 先货后款：占用企业授信额度并生成应收账款，到期由结算模块核销。
 */
@Injectable()
export class PeriodPaymentChannel implements PaymentChannel {
  readonly type = PaymentChannelType.PERIOD;
  /** 默认账期天数 */
  private readonly defaultPeriodDays = 30;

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
        message: `账期额度不足，可用 ${(available / 100).toFixed(2)}，需付 ${(request.amount / 100).toFixed(2)}`,
      };
    }

    const periodDays = request.periodDays ?? this.defaultPeriodDays;
    const dueDate = new Date(Date.now() + periodDays * 24 * 60 * 60 * 1000);

    return {
      success: true,
      channelTradeNo: `PER${Date.now().toString(36).toUpperCase()}`,
      payload: {
        channel: this.type,
        paymentNo: request.paymentNo,
        amount: request.amount,
        periodDays,
        dueDate: dueDate.toISOString(),
        creditUsed: used + request.amount,
        creditLimit: limit,
        message: '账期支付成功，货款到期结算',
      },
    };
  }

  async query(paymentNo: string): Promise<PayResult> {
    return { success: false, payload: { paymentNo } };
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    // 账期退款：冲销应收并释放占用额度
    return {
      success: true,
      channelRefundNo: `PERRF${Date.now().toString(36).toUpperCase()}`,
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
    // 账期支付为内部链路，无渠道回调签名
    return true;
  }
}
