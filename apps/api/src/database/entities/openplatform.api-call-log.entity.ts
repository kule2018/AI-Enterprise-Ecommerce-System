import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 开放接口调用日志（文档 24.4）。
 *
 * 全量留存（应用、方法、参数摘要、耗时、结果），参数仅存摘要不落明文，
 * 敏感字段（手机号、证件号、成本价、风控明细）在摘要阶段脱敏。
 */
@Entity('open_api_call_log')
export class ApiCallLog extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  appId: string;

  @Column({ type: 'varchar', length: 8 })
  method: string;

  @Column({ type: 'varchar', length: 255 })
  path: string;

  /** 参数摘要（脱敏后） */
  @Column({ type: 'varchar', length: 512, nullable: true })
  paramsDigest: string | null;

  @Column({ type: 'int', default: 0 })
  durationMs: number;

  /** SUCCESS / FAILURE */
  @Column({ type: 'varchar', length: 16, default: 'SUCCESS' })
  result: string;

  @Column({ type: 'int', default: 200 })
  statusCode: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  traceId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;
}
