import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 风控黑名单（文档 11.4） */
@Entity('risk_blacklist')
export class Blacklist extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  /** BLACK_USER / BLACK_PHONE / BLACK_IP / BLACK_SKU */
  @Column({ type: 'varchar', length: 24 })
  type: string;

  @Index()
  @Column({ type: 'varchar', length: 128 })
  value: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  reason: string | null;

  @Column({ type: 'datetime', nullable: true })
  expireAt: Date | null;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
