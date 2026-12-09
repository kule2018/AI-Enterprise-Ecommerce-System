import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BehaviorEvent } from '../../database/entities/user.behavior-event.entity';
import { TRACE_STORAGE } from '../../common/utils/trace';

export interface TrackEventDto {
  tenantId: string;
  userId?: string | null;
  eventType: string;
  eventName: string;
  targetType?: string;
  targetId?: string;
  payload?: Record<string, any>;
  traceId?: string;
  occurredAt?: Date;
  eventVersion?: number;
}

const VALID_EVENT_TYPES = new Set([
  'EXPOSURE',
  'CLICK',
  'FAVORITE',
  'CART',
  'ORDER',
  'PAY',
  'SEARCH',
  'REVIEW',
]);
const EVENT_NAME_PATTERN = /^[a-z][a-z0-9_]{2,63}$/;

/**
 * 行为特征事件采集（文档 23.3）。
 *
 * 采集写入走旁路，不阻塞主交易链路：写库失败只记日志、不向上抛。
 * 事件统一命名与版本化，携带 TraceId 与租户标识。
 */
@Injectable()
export class BehaviorService {
  private readonly logger = new Logger(BehaviorService.name);
  private readonly batchLimit = 200;

  constructor(
    @InjectRepository(BehaviorEvent)
    private readonly repo: Repository<BehaviorEvent>,
  ) {}

  /** 单条采集 */
  async track(dto: TrackEventDto): Promise<void> {
    await this.trackBatch({ tenantId: dto.tenantId, userId: dto.userId, events: [dto] });
  }

  /** 批量上报，单次上限 200 条 */
  async trackBatch(dto: {
    tenantId: string;
    userId?: string | null;
    events: TrackEventDto[];
  }): Promise<{ accepted: number }> {
    if (!Array.isArray(dto.events) || dto.events.length === 0) {
      throw new BadRequestException('事件列表不能为空');
    }
    if (dto.events.length > this.batchLimit) {
      throw new BadRequestException(`单次最多上报 ${this.batchLimit} 条事件`);
    }

    const currentTraceId = TRACE_STORAGE.getStore()?.traceId ?? null;
    const entities = dto.events.map((event) => {
      this.validate(event);
      return this.repo.create({
        tenantId: dto.tenantId,
        userId: event.userId ?? dto.userId ?? null,
        eventType: event.eventType,
        eventName: event.eventName,
        eventVersion: event.eventVersion ?? 1,
        targetType: event.targetType ?? null,
        targetId: event.targetId ?? null,
        payload: event.payload ? JSON.stringify(event.payload) : null,
        traceId: event.traceId ?? currentTraceId,
        occurredAt: event.occurredAt ?? new Date(),
        featureVersion: 1,
      });
    });

    try {
      await this.repo.save(entities);
      return { accepted: entities.length };
    } catch (e) {
      // 旁路采集不阻塞主链路
      this.logger.warn(`行为事件写入失败: ${(e as Error)?.message ?? String(e)}`);
      return { accepted: 0 };
    }
  }

  private validate(event: TrackEventDto): void {
    if (!VALID_EVENT_TYPES.has(event.eventType)) {
      throw new BadRequestException(`不支持的事件类型: ${event.eventType}`);
    }
    if (!EVENT_NAME_PATTERN.test(event.eventName)) {
      throw new BadRequestException(`事件名不符合规范（小写字母/数字/下划线，3~64 位）: ${event.eventName}`);
    }
  }

  /** 实时特征：最近 N 次行为 */
  async getUserRecentEvents(
    tenantId: string,
    userId: string,
    limit = 20,
  ): Promise<BehaviorEvent[]> {
    return this.repo.find({
      where: { tenantId, userId },
      order: { occurredAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }

  /** 事件计数统计 */
  async getEventStats(
    tenantId: string,
    eventType?: string,
    since?: Date,
    until?: Date,
  ): Promise<Array<{ eventType: string; count: string }>> {
    const qb = this.repo
      .createQueryBuilder('e')
      .select('e.eventType', 'eventType')
      .addSelect('COUNT(e.id)', 'count')
      .where('e.tenantId = :tenantId', { tenantId });
    if (eventType) qb.andWhere('e.eventType = :eventType', { eventType });
    if (since) qb.andWhere('e.occurredAt >= :since', { since });
    if (until) qb.andWhere('e.occurredAt <= :until', { until });
    return qb.groupBy('e.eventType').getRawMany();
  }
}
