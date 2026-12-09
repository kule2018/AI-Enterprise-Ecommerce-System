import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { Order } from '../../database/entities/order.order.entity';
import { Payment } from '../../database/entities/payment.payment.entity';
import { Refund } from '../../database/entities/payment.refund.entity';
import { User } from '../../database/entities/user.user.entity';
import { OrderStatus, PaymentStatus } from '../../common/constants/enums';

/**
 * 交易数据看板（文档 11.6）：订单量、GMV、支付转化、退款率。
 */
@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    @InjectRepository(Refund) private readonly refundRepo: Repository<Refund>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  async overview(tenantId: string, days = 7): Promise<any> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const orders = await this.orderRepo.find({
      where: { tenantId, createdAt: Between(since, new Date()) },
    });
    const payments = await this.paymentRepo.find({
      where: { tenantId, createdAt: Between(since, new Date()) },
    });
    const refunds = await this.refundRepo.find({
      where: { tenantId, createdAt: Between(since, new Date()) },
    });

    const orderCount = orders.length;
    const paidOrders = orders.filter(
      (o) => o.status !== OrderStatus.PENDING_PAYMENT &&
        o.status !== OrderStatus.CANCELLED &&
        o.status !== OrderStatus.CLOSED,
    );
    const gmv = paidOrders.reduce(
      (sum, o) => sum + Number(o.payAmount),
      0,
    );
    const refundTotal = refunds
      .filter((r) => r.status === 'SUCCESS')
      .reduce((sum, r) => sum + Number(r.amount), 0);

    const successfulPayments = payments.filter(
      (p) => p.status === PaymentStatus.SUCCESS,
    );

    // 按天分组
    const daily: Array<{ date: string; orders: number; gmv: number }> = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      const dayOrders = orders.filter(
        (o) => o.createdAt.toISOString().slice(0, 10) === key,
      );
      daily.push({
        date: key,
        orders: dayOrders.length,
        gmv:
          dayOrders
            .filter(
              (o) =>
                o.status !== OrderStatus.PENDING_PAYMENT &&
                o.status !== OrderStatus.CANCELLED &&
                o.status !== OrderStatus.CLOSED,
            )
            .reduce((sum, o) => sum + Number(o.payAmount), 0) / 100,
      });
    }

    const byStatus = Object.values(OrderStatus).map((status) => ({
      status,
      count: orders.filter((o) => o.status === status).length,
    }));

    const totalUsers = await this.userRepo.count({ where: { tenantId } });

    return {
      metrics: {
        orderCount,
        gmv: gmv / 100,
        paidOrderCount: paidOrders.length,
        payConversionRate:
          orderCount > 0
            ? Number(((paidOrders.length / orderCount) * 100).toFixed(2))
            : 0,
        refundAmount: refundTotal / 100,
        refundRate:
          gmv > 0
            ? Number(((refundTotal / gmv) * 100).toFixed(2))
            : 0,
        avgOrderValue:
          paidOrders.length > 0
            ? Number((gmv / paidOrders.length / 100).toFixed(2))
            : 0,
        successfulPayments: successfulPayments.length,
        totalUsers,
      },
      daily,
      byStatus,
    };
  }
}
