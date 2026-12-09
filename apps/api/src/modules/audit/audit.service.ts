import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../../database/entities/audit.audit-log.entity';
import { AuditResult } from '../../common/constants/enums';
import { TraceService } from '../../common/utils/trace';

export interface AuditRecordInput {
  tenantId: string;
  userId?: string | null;
  operatorType?: string | null;
  module: string;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  result?: AuditResult;
  message?: string | null;
  detail?: any;
  ip?: string | null;
  userAgent?: string | null;
  traceId?: string;
}

/**
 * 审计服务（落地约束 #8）：关键交易操作、AI 提案确认、权限变更可追溯。
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog) private readonly auditRepo: Repository<AuditLog>,
    private readonly traceService: TraceService,
  ) {}

  async record(input: AuditRecordInput): Promise<void> {
    try {
      const traceId = input.traceId ?? this.traceService.traceId;
      await this.auditRepo.save(
        this.auditRepo.create({
          tenantId: input.tenantId,
          traceId,
          userId: input.userId ?? null,
          operatorType: input.operatorType ?? 'USER',
          module: input.module,
          action: input.action,
          targetType: input.targetType ?? null,
          targetId: input.targetId ?? null,
          result: input.result ?? AuditResult.SUCCESS,
          message: input.message?.slice(0, 500) ?? null,
          detail:
            input.detail === undefined
              ? null
              : typeof input.detail === 'string'
                ? input.detail
                : JSON.stringify(input.detail),
          ip: input.ip ?? null,
          userAgent: input.userAgent?.slice(0, 256) ?? null,
        }),
      );
    } catch (e) {
      // 审计失败不能影响主流程
      this.logger.error(`审计日志写入失败: ${(e as Error).message}`);
    }
  }

  async list(params: {
    tenantId: string;
    module?: string;
    action?: string;
    userId?: string;
    traceId?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 200);
    const qb = this.auditRepo
      .createQueryBuilder('a')
      .where('a.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.module) qb.andWhere('a.module = :module', { module: params.module });
    if (params.action) qb.andWhere('a.action = :action', { action: params.action });
    if (params.userId) qb.andWhere('a.userId = :userId', { userId: params.userId });
    if (params.traceId) {
      qb.andWhere('a.traceId = :traceId', { traceId: params.traceId });
    }
    const [list, total] = await qb
      .orderBy('a.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total };
  }
}
