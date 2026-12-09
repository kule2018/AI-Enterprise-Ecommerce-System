import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { BusinessModel } from '../../common/constants/enums';

/** 租户（多租户隔离根） */
@Entity('iam_tenant')
export class Tenant extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  code: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  /** 经营模式：B2C / B2B / B2B2C / S2B2C */
  @Column({ type: 'varchar', length: 16, default: BusinessModel.B2C })
  businessModel: BusinessModel;

  @Column({ type: 'varchar', length: 32, default: 'ACTIVE' })
  status: string;

  /** 租户级配额：AI 模型调用次数上限 */
  @Column({ type: 'int', default: 100000 })
  aiQuota: number;

  @Column({ type: 'int', default: 0 })
  aiUsed: number;

  @Column({ type: 'varchar', length: 32, nullable: true })
  contactName: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  contactPhone: string | null;
}
