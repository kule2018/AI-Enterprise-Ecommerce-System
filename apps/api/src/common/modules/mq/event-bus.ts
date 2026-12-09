import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DeadLetter } from '../../../database/entities/mq.dead-letter.entity';

export interface DomainEvent<T = any> {
  eventId: string;
  type: string;
  topic: string;
  aggregateId?: string;
  occurredAt: number;
  payload: T;
  traceId?: string;
}

export type EventHandler<T = any> = (event: DomainEvent<T>) => Promise<void> | void;

/**
 * 内存事件总线（生产环境可替换为 Kafka/RocketMQ Producer）。
 * 支持重试（指数退避）与死信队列，对齐落地约束 #2。
 */
@Injectable()
export class EventBus implements OnModuleDestroy {
  private readonly logger = new Logger(EventBus.name);
  private readonly handlers = new Map<string, EventHandler[]>();
  private deadLetters: DomainEvent[] = [];
  private readonly maxRetries = 5;

  constructor(
    @InjectRepository(DeadLetter)
    private readonly deadLetterRepo: Repository<DeadLetter>,
  ) {}

  subscribe(type: string, handler: EventHandler): void {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type)!.push(handler);
  }

  async publish<T>(event: Omit<DomainEvent<T>, 'eventId' | 'occurredAt'> & { eventId?: string; occurredAt?: number }): Promise<void> {
    const full: DomainEvent<T> = {
      eventId: event.eventId ?? `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
      type: event.type,
      topic: event.topic,
      aggregateId: event.aggregateId,
      occurredAt: event.occurredAt ?? Date.now(),
      payload: event.payload,
      traceId: event.traceId,
    };
    const handlers = this.handlers.get(full.type) ?? [];
    if (handlers.length === 0) {
      this.logger.debug(`无处理器订阅事件 ${full.type}`);
      return;
    }
    for (const handler of handlers) {
      await this.invokeWithRetry(handler, full);
    }
  }

  private async invokeWithRetry(handler: EventHandler, event: DomainEvent): Promise<void> {
    let attempt = 0;
    let lastError = '';
    while (attempt < this.maxRetries) {
      try {
        await handler(event);
        return;
      } catch (e) {
        attempt += 1;
        lastError = (e as Error)?.message ?? String(e);
        const delay = 2 ** attempt * 100;
        this.logger.warn(
          `事件 ${event.type} 处理失败(第${attempt}次): ${lastError}`,
        );
        if (attempt >= this.maxRetries) {
          await this.moveToDeadLetter(event, attempt, lastError);
          return;
        }
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  /** 死信落库（内存队列仅作快速索引） */
  private async moveToDeadLetter(
    event: DomainEvent,
    retryCount: number,
    lastError: string,
  ): Promise<void> {
    if (!this.deadLetters.some((d) => d.eventId === event.eventId)) {
      this.deadLetters.push(event);
    }
    try {
      const exists = await this.deadLetterRepo.findOne({
        where: { eventId: event.eventId },
      });
      if (exists) return;
      await this.deadLetterRepo.save(
        this.deadLetterRepo.create({
          eventId: event.eventId,
          type: event.type,
          topic: event.topic,
          aggregateId: event.aggregateId ?? null,
          occurredAt: String(event.occurredAt),
          payload: JSON.stringify(event.payload ?? {}),
          traceId: event.traceId ?? null,
          status: 'PENDING',
          retryCount,
          lastError: lastError.slice(0, 500),
        }),
      );
      this.logger.error(
        `事件 ${event.type} 进入死信队列，eventId=${event.eventId}（已落库）`,
      );
    } catch (e) {
      this.logger.error(`死信落库失败: ${(e as Error).message}`);
    }
  }

  async listDeadLetters(status?: string): Promise<any[]> {
    try {
      const qb = this.deadLetterRepo.createQueryBuilder('d');
      if (status) qb.where('d.status = :status', { status });
      const list = await qb.orderBy('d.createdAt', 'DESC').getMany();
      return list.map((d) => ({
        id: d.id,
        eventId: d.eventId,
        type: d.type,
        topic: d.topic,
        aggregateId: d.aggregateId,
        occurredAt: Number(d.occurredAt),
        payload: d.payload ? JSON.parse(d.payload) : {},
        traceId: d.traceId,
        status: d.status,
        retryCount: d.retryCount,
        lastError: d.lastError,
        replayedAt: d.replayedAt,
        createdAt: d.createdAt,
      }));
    } catch (e) {
      this.logger.error(`死信查询失败: ${(e as Error).message}`);
      return [...this.deadLetters];
    }
  }

  /** 重放死信：重新投递到原事件处理器 */
  async replayDeadLetter(id: string): Promise<{ success: boolean; message: string }> {
    try {
      const record = await this.deadLetterRepo.findOne({ where: { id } });
      if (!record) {
        const inMemory = this.deadLetters.find((e) => e.eventId === id);
        if (!inMemory) return { success: false, message: '死信不存在' };
        await this.publish({
          type: inMemory.type,
          topic: inMemory.topic,
          aggregateId: inMemory.aggregateId,
          payload: inMemory.payload,
          traceId: inMemory.traceId,
        });
        return { success: true, message: '已从内存队列重放' };
      }

      const event: DomainEvent = {
        eventId: record.eventId,
        type: record.type,
        topic: record.topic,
        aggregateId: record.aggregateId ?? undefined,
        occurredAt: Number(record.occurredAt),
        payload: JSON.parse(record.payload ?? '{}'),
        traceId: record.traceId ?? undefined,
      };
      const handlers = this.handlers.get(event.type) ?? [];
      if (!handlers.length) {
        return { success: false, message: `事件 ${event.type} 无订阅处理器` };
      }
      for (const handler of handlers) {
        await handler(event);
      }
      record.status = 'REPLAYED';
      record.replayedAt = new Date();
      await this.deadLetterRepo.save(record);
      this.deadLetters = this.deadLetters.filter(
        (e) => e.eventId !== event.eventId,
      );
      return { success: true, message: '死信重放成功' };
    } catch (e) {
      return { success: false, message: (e as Error).message };
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.deadLetters.length = 0;
    this.handlers.clear();
  }
}
