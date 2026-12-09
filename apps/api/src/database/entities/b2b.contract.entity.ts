import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 合同（文档 11.2：合同数字化） */
@Entity('b2b_contract')
export class Contract extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32 })
  contractNo: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 128 })
  title: string;

  @Column({ type: 'bigint', default: 0 })
  amount: string;

  @Column({ type: 'datetime', nullable: true })
  startAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  endAt: Date | null;

  /** DRAFT / SIGNED / EXPIRED / TERMINATED */
  @Column({ type: 'varchar', length: 16, default: 'DRAFT' })
  status: string;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  @Column({ type: 'datetime', nullable: true })
  signedAt: Date | null;
}
