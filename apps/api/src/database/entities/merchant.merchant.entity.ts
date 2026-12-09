import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 供应商/商家（文档 11.3：入驻、审核） */
@Entity('mch_merchant')
export class Merchant extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  code: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  contactName: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  contactPhone: string | null;

  /** 资质材料 JSON：[{type,name,url}] */
  @Column({ type: 'text', nullable: true })
  qualifications: string | null;

  /** PENDING / APPROVED / REJECTED */
  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  auditStatus: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  auditorId: string | null;

  @Column({ type: 'datetime', nullable: true })
  auditedAt: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  auditRemark: string | null;

  /** 平台佣金比例（基点，如 500 表示 5%） */
  @Column({ type: 'int', default: 500 })
  commissionRate: number;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
