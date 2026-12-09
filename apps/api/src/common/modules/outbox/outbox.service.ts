import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OutboxMessage } from '../../../database/entities/outbox-message.entity';
import { EventBus, DomainEvent } from '../mq/event-bus';

/**
 * 本地消息表（Outbox）：落地约束 #4「跨服务一致性采用本地消息表/Outbox + MQ」。
 * 生产者本地事务写业务表 + 写 outbox，投递器异步发布到 MQ。
 */
@Injectable()
export class OutboxService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OutboxService.name);
  private timer: NodeJS.Timeout | null = null;
  private readonly batchSize = 100;
  private readonly pollIntervalMs = 2000;

  constructor(
    @InjectRepository(OutboxMessage)
    private readonly repo: Repository<OutboxMessage>,
    private readonly eventBus: EventBus,
  ) {}

  /** 在业务事务内调用：把事件与业务数据一起落库 */
  async enqueue<T>(
    type: string,
    topic: string,
    aggregateId: string | undefined,
    payload: T,
    traceId?: string,
  ): Promise<OutboxMessage> {
    const message = this.repo.create({
      eventId: `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
      type,
      topic,
      aggregateId: aggregateId ?? null,
      payload: JSON.stringify(payload ?? {}),
      traceId: traceId ?? null,
      status: 'PENDING',
      retryCount: 0,
    });
    return this.repo.save(message);
  }

  /** 投递器：扫描待投递消息并发布 */
  async flush(): Promise<number> {
    const pending = await this.repo.find({
      where: { status: 'PENDING' },
      order: { createdAt: 'ASC' },
      take: this.batchSize,
    });
    let published = 0;
    for (const msg of pending) {
      try {
        const event: DomainEvent = {
          eventId: msg.eventId,
          type: msg.type,
          topic: msg.topic,
          aggregateId: msg.aggregateId ?? undefined,
          occurredAt: msg.createdAt.getTime(),
          payload: JSON.parse(msg.payload),
          traceId: msg.traceId ?? undefined,
        };
        await this.eventBus.publish(event);
        msg.status = 'SENT';
        msg.sentAt = new Date();
        await this.repo.save(msg);
        published += 1;
      } catch (e) {
        msg.retryCount += 1;
        if (msg.retryCount >= 10) {
          msg.status = 'DEAD';
          this.logger.error(`消息进入死信: ${msg.eventId} ${msg.type}`);
        } else {
          msg.status = 'PENDING';
        }
        msg.lastError = (e as Error)?.message ?? String(e);
        await this.repo.save(msg);
      }
    }
    return published;
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      this.flush().catch((e) => this.logger.error(`Outbox 投递失败: ${e.message}`));
    }, this.pollIntervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
