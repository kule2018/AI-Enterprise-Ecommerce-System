import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 开放平台 API Key */
@Entity('iam_api_key')
export class ApiKey extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  key: string;

  @Column({ type: 'varchar', length: 128 })
  secret: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ownerId: string | null;

  /** 权限范围（逗号分隔的权限编码） */
  @Column({ type: 'text', default: '' })
  scopes: string;

  /** 每分钟调用配额 */
  @Column({ type: 'int', default: 600 })
  rateLimit: number;

  @Column({ type: 'datetime', nullable: true })
  expiresAt: Date | null;

  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @Column({ type: 'datetime', nullable: true })
  lastUsedAt: Date | null;
}
