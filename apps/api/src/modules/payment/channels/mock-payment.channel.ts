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
 * Mock 支付渠道：本地可完整跑通支付链路，便于开发与 CI。
 * 签名使用 HMAC-SHA256，模拟渠道验签逻辑。
 */
@Injectable()
export class MockPaymentChannel implements PaymentChannel {
  readonly type = PaymentChannelType.MOCK;
  private readonly logger = new Logger(MockPaymentChannel.name);
  private readonly secret = 'mock-channel-secret';

  async pay(request: PayRequest): Promise<PayResult> {
    const channelTradeNo = `MOCK${Date.now().toString(36).toUpperCase()}`;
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
        /** 前端唤起支付时使用的模拟信息 */
        payUrl: `mock://pay?paymentNo=${request.paymentNo}&sign=${sign}`,
      },
    };
  }

  async query(paymentNo: string): Promise<PayResult> {
    return {
      success: false,
      payload: { paymentNo, status: 'UNKNOWN' },
    };
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    return {
      success: true,
      channelRefundNo: `MOCKRF${Date.now().toString(36).toUpperCase()}`,
    };
  }

  parseCallback(raw: any): CallbackResult {
    const { paymentNo, amount, channelTradeNo, sign, success } = raw ?? {};
    const verified = this.verifySign({ paymentNo, amount, sign });
    return {
      verified,
      channelTradeNo: channelTradeNo ?? '',
      amount: Number(amount ?? 0),
      success: success !== false,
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
