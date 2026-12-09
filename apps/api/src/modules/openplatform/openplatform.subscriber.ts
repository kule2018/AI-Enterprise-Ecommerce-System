import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { EventBus, DomainEvent } from '../../common/modules/mq/event-bus';
import { OutboxService } from '../../common/modules/outbox/outbox.service';
import { OpenPlatformService } from './openplatform.service';

/**
 * 开放平台事件订阅（文档 24.3）。
 *
 * 把领域事件翻译为开放事件并派发给已订阅的应用：
 * - order.created                -> ORDER_CREATED
 * - payment.succeeded            -> PAYMENT_SUCCESS
 * - order.status.shipped         -> ORDER_SHIPPED
 * - aftersale.status.changed     -> AFTERSALE_STATUS_CHANGED
 * - billing.settlement.created   -> SETTLEMENT_CREATED
 *
 * 投递链路：领域事件 -> 本地消息表 -> 事件总线 -> Webhook 投递，
 * 保证「异步投递不阻塞主交易链路」（文档 22.3 / 24.3）。
 */
@Injectable()
export class OpenPlatformSubscriber implements OnModuleInit {
  private readonly logger = new Logger(OpenPlatformSubscriber.name);

  constructor(
    private readonly eventBus: EventBus,
    private readonly outbox: OutboxService,
    private readonly openPlatformService: OpenPlatformService,
  ) {}

  onModuleInit(): void {
    this.eventBus.subscribe('order.created', (e) =>
      this.enqueue('ORDER_CREATED', e),
    );
    this.eventBus.subscribe('payment.succeeded', (e) =>
      this.enqueue('PAYMENT_SUCCESS', e),
    );
    this.eventBus.subscribe('order.status.shipped', (e) =>
      this.enqueue('ORDER_SHIPPED', e),
    );
    this.eventBus.subscribe('aftersale.status.changed', (e) =>
      this.enqueue('AFTERSALE_STATUS_CHANGED', e),
    );
    this.eventBus.subscribe('billing.settlement.created', (e) =>
      this.enqueue('SETTLEMENT_CREATED', e),
    );
    // 二次投递：本地消息表投递后真正发起 Webhook 推送
    this.eventBus.subscribe('open.webhook.dispatch', (e) =>
      this.dispatch(e),
    );
    this.logger.log('开放平台事件订阅者已注册');
  }

  /** 领域事件 -> 开放投递事件（写入本地消息表，异步出队） */
  private async enqueue(
    eventType: string,
    event: DomainEvent,
  ): Promise<void> {
    const payload = event.payload ?? {};
    const tenantId = (payload.tenantId as string) ?? '';
    if (!tenantId) return;
    await this.outbox.enqueue(
      'open.webhook.dispatch',
      'ecommerce.open.events',
      event.aggregateId ?? tenantId,
      {
        tenantId,
        eventType,
        data: {
          ...payload,
          aggregateId: event.aggregateId ?? null,
          occurredAt: event.occurredAt,
        },
        traceId: event.traceId ?? null,
      },
      event.traceId,
    );
  }

  /** 开放投递事件 -> Webhook 投递 */
  private async dispatch(event: DomainEvent): Promise<void> {
    const payload = event.payload ?? {};
    const tenantId = payload.tenantId as string;
    const eventType = payload.eventType as string;
    if (!tenantId || !eventType) return;
    await this.openPlatformService.dispatchEvent(
      tenantId,
      eventType,
      payload.data ?? {},
      (payload.traceId as string) ?? event.traceId,
    );
  }
}
