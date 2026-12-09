import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  CurrentUser,
  Public,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { PaymentService } from './payment.service';
import { PaymentChannelType } from '../../common/constants/enums';

export class CreatePaymentDto {
  orderId: string;
  channel?: PaymentChannelType;
  idempotencyKey?: string;
  /** 账期天数（PERIOD 渠道） */
  periodDays?: number;
}

export class CallbackDto {
  paymentNo: string;
  amount: number;
  channelTradeNo?: string;
  sign?: string;
  success?: boolean;
  result?: string;
}

export class ApplyRefundDto {
  orderId: string;
  amount: number;
  reason?: string;
}

export class AuditRefundDto {
  approved: boolean;
  remark?: string;
}

@Controller('payments')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post()
  async create(
    @Body() dto: CreatePaymentDto,
    @CurrentUser() user: AuthUser,
  ) {
    const idempotencyKey =
      dto.idempotencyKey ?? `pay:${user.userId}:${dto.orderId}`;
    return this.paymentService.createPayment({
      orderId: dto.orderId,
      userId: user.userId,
      tenantId: user.tenantId,
      channel: dto.channel,
      idempotencyKey,
      periodDays: dto.periodDays,
    });
  }

  /** 可用支付方式（结算页选择） */
  @Get('methods')
  async methods(
    @CurrentUser() user: AuthUser,
    @Query('amount') amount?: number,
    @Query('orderType') orderType?: string,
  ) {
    return this.paymentService.listPaymentMethods({
      tenantId: user.tenantId,
      userId: user.userId,
      amount: Number(amount) || 0,
      orderType,
    });
  }

  /** 账期应收台账 */
  @RequirePermissions('receivable:list')
  @Get('receivables')
  async receivables(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.paymentService.listReceivables({
      tenantId: user.tenantId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 账期应收核销 */
  @RequirePermissions('receivable:settle')
  @Post('receivables/:id/settle')
  async settleReceivable(@Param('id') id: string) {
    return this.paymentService.settleReceivable(id);
  }

  /** 渠道异步回调（公开，需验签） */
  @Public()
  @Post('callback/:channel')
  async callback(
    @Param('channel') channel: PaymentChannelType,
    @Body() dto: CallbackDto,
  ) {
    return this.paymentService.handleCallback(channel, dto);
  }

  /** 开发环境模拟支付成功 */
  @Public()
  @Post('mock/:paymentNo/success')
  async mockSuccess(@Param('paymentNo') paymentNo: string) {
    return this.paymentService.mockPaySuccess(paymentNo);
  }

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('orderId') orderId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.paymentService.listPayments({
      tenantId: user.tenantId,
      orderId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
      scope: {
        userId: user.userId,
        tenantId: user.tenantId,
        orgId: user.orgId,
        dataScope: user.dataScope,
      },
    });
  }
}

@Controller('refunds')
export class RefundController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post()
  async apply(@Body() dto: ApplyRefundDto, @CurrentUser() user: AuthUser) {
    return this.paymentService.applyRefund({
      orderId: dto.orderId,
      userId: user.userId,
      amount: Math.round(dto.amount * 100),
      reason: dto.reason,
    });
  }

  @RequirePermissions('refund:audit')
  @Post(':id/audit')
  async audit(
    @Param('id') id: string,
    @Body() dto: AuditRefundDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.paymentService.approveRefund(
      id,
      user.userId,
      dto.approved,
      dto.remark,
    );
  }

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('orderId') orderId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.paymentService.listRefunds({
      tenantId: user.tenantId,
      orderId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
      scope: {
        userId: user.userId,
        tenantId: user.tenantId,
        orgId: user.orgId,
        dataScope: user.dataScope,
      },
    });
  }
}
