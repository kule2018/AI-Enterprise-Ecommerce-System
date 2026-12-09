import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/**
 * 开放平台应用（文档 24.1）。
 *
 * 应用是第三方系统对接平台的身份主体：
 * - 凭证：appKey 公开标识，appSecret 仅创建时明文返回一次，库内存哈希；
 * - 授权范围（scopes）：按能力划分，最小权限原则；
 * - 回调白名单：Webhook 回调地址必须命中白名单；
 * - 配额：每分钟调用限流 + 日配额双控。
 */
@Entity('open_app')
export class OpenApp extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** 应用标识（公开） */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  appKey: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  /** SELF（自有）/ THIRD_PARTY（第三方） */
  @Column({ type: 'varchar', length: 16, default: 'THIRD_PARTY' })
  type: string;

  @Column({ type: 'varchar', length: 64 })
  ownerUserId: string;

  /** appSecret 哈希（明文仅创建时返回一次） */
  @Column({ type: 'varchar', length: 128 })
  appSecretHash: string;

  /** 回调地址白名单 JSON：["https://x.com/hook"] */
  @Column({ type: 'text', nullable: true })
  callbackWhitelist: string | null;

  /** 授权范围 JSON：["catalog:read","order:read"] */
  @Column({ type: 'text', nullable: true })
  scopes: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  accessToken: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  refreshToken: string | null;

  @Column({ type: 'datetime', nullable: true })
  tokenExpiresAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  refreshTokenExpiresAt: Date | null;

  /** 每分钟调用上限 */
  @Column({ type: 'int', default: 600 })
  rateLimitPerMinute: number;

  /** 日配额 */
  @Column({ type: 'int', default: 100000 })
  dailyQuota: number;

  /** 当日已用次数 */
  @Column({ type: 'int', default: 0 })
  usedToday: number;

  /** 配额统计日（YYYY-MM-DD），跨日自动重置 */
  @Column({ type: 'varchar', length: 10, default: '' })
  quotaDate: string;

  /** ACTIVE / DISABLED / REVOKED */
  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;

  @Column({ type: 'datetime', nullable: true })
  revokedAt: Date | null;
}
