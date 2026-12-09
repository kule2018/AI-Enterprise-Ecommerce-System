import { Injectable, Logger } from '@nestjs/common';
import { Interval, Cron } from '@nestjs/schedule';
import { OrderService } from '../order/order.service';
import { InventoryService } from '../inventory/inventory.service';
import { OutboxService } from '../../common/modules/outbox/outbox.service';
import { B2BPurchaseService } from '../b2b/b2b-purchase.service';
import { BillingService } from '../billing/billing.service';

/**
 * 定时任务：订单超时关单、库存预占释放、Outbox 投递、周期性采购。
 */
@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly orderService: OrderService,
    private readonly inventoryService: InventoryService,
    private readonly outboxService: OutboxService,
    private readonly b2bPurchaseService: B2BPurchaseService,
    private readonly billingService: BillingService,
  ) {}

  /** 每 30 秒检查超时未支付订单 */
  @Interval('order-close', 30_000)
  async closeExpiredOrders(): Promise<void> {
    try {
      const count = await this.orderService.closeExpiredOrders();
      if (count) this.logger.log(`自动关闭超时订单 ${count} 笔`);
    } catch (e) {
      this.logger.error(`超时关单任务失败: ${(e as Error).message}`);
    }
  }

  /** 每分钟清理过期库存预占 */
  @Interval('stock-release', 60_000)
  async releaseExpiredStock(): Promise<void> {
    try {
      const count = await this.inventoryService.releaseExpiredLocks();
      if (count) this.logger.log(`释放过期库存预占 ${count} 条`);
    } catch (e) {
      this.logger.error(`库存释放任务失败: ${(e as Error).message}`);
    }
  }

  /** 每 5 秒投递 Outbox */
  @Interval('outbox-flush', 5_000)
  async flushOutbox(): Promise<void> {
    try {
      const count = await this.outboxService.flush();
      if (count) this.logger.debug(`投递本地消息 ${count} 条`);
    } catch (e) {
      this.logger.error(`Outbox 投递失败: ${(e as Error).message}`);
    }
  }

  /** 每 5 分钟执行到期的周期性采购清单 */
  @Interval('b2b-cycle-purchase', 300_000)
  async runCyclePurchase(): Promise<void> {
    try {
      const result = await this.b2bPurchaseService.runDueCycles();
      if (result.executed) {
        this.logger.log(`周期性采购执行 ${result.executed} 个清单`);
      }
    } catch (e) {
      this.logger.error(`周期性采购任务失败: ${(e as Error).message}`);
    }
  }

  /** 每日 02:00 自动对账（文档 9.4） */
  @Cron('0 0 2 * * *', { name: 'daily-reconciliation' })
  async dailyReconciliation(): Promise<void> {
    try {
      const result = await this.billingService.runDailyReconciliation();
      this.logger.log(
        `每日对账完成：${result.tenants} 个租户，${result.unbalanced} 个存在差异`,
      );
    } catch (e) {
      this.logger.error(`每日对账失败: ${(e as Error).message}`);
    }
  }
}
