import { Injectable } from '@nestjs/common';
import { createHmac } from 'crypto';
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
 * 支付宝支付渠道适配器（示例实现）。
 * 生产环境需替换为官方 SDK 调用与 RSA2 验签。
 */
@Injectable()
export class AlipayPaymentChannel implements PaymentChannel {
  readonly type = PaymentChannelType.ALIPAY;
  private readonly secret = process.env.ALIPAY_PAY_SECRET ?? 'ali-dev-secret';

  async pay(request: PayRequest): Promise<PayResult> {
    const channelTradeNo = `ALI${Date.now().toString(36).toUpperCase()}`;
    const sign = this.sign(request.paymentNo, request.amount);
    return {
      success: true,
      channelTradeNo,
      payload: {
        channel: this.type,
        paymentNo: request.paymentNo,
        amount: request.amount,
        channelTradeNo,
        sign,
        payUrl: `alipays://platformapi/startapp?sign=${sign}`,
        timeStamp: String(Math.floor(Date.now() / 1000)),
      },
    };
  }

  async query(paymentNo: string): Promise<PayResult> {
    return { success: false, payload: { paymentNo, status: 'UNKNOWN' } };
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    return {
      success: true,
      channelRefundNo: `ALIRF${Date.now().toString(36).toUpperCase()}`,
    };
  }

  parseCallback(raw: any): CallbackResult {
    const { paymentNo, amount, channelTradeNo, sign, result } = raw ?? {};
    return {
      verified: this.verifySign({ paymentNo, amount, sign }),
      channelTradeNo: channelTradeNo ?? '',
      amount: Number(amount ?? 0),
      success: result === 'SUCCESS' || result === true,
      raw,
    };
  }

  verifySign(raw: any): boolean {
    if (!raw?.paymentNo || !raw?.sign) return false;
    const expected = this.sign(raw.paymentNo, Number(raw.amount ?? 0));
    return expected === raw.sign;
  }

  private sign(paymentNo: string, amount: number): string {
    return createHmac('sha256', this.secret)
      .update(`${paymentNo}:${amount}`)
      .digest('hex');
  }
}
