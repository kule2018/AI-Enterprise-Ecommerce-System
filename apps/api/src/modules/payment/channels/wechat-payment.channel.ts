import { Injectable, Logger } from '@nestjs/common';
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
 * 微信支付渠道适配器（示例实现）。
 * 生产环境需替换为官方 SDK 调用与证书验签。
 */
@Injectable()
export class WechatPaymentChannel implements PaymentChannel {
  readonly type = PaymentChannelType.WECHAT;
  private readonly logger = new Logger(WechatPaymentChannel.name);
  private readonly secret = process.env.WECHAT_PAY_SECRET ?? 'wx-dev-secret';

  async pay(request: PayRequest): Promise<PayResult> {
    const channelTradeNo = `WX${Date.now().toString(36).toUpperCase()}`;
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
        payUrl: `weixin://wxpay/bizpayurl?pr=${sign}`,
        timeStamp: String(Math.floor(Date.now() / 1000)),
        nonceStr: Math.random().toString(36).slice(2),
      },
    };
  }

  async query(paymentNo: string): Promise<PayResult> {
    return { success: false, payload: { paymentNo } };
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    return {
      success: true,
      channelRefundNo: `WXRF${Date.now().toString(36).toUpperCase()}`,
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
