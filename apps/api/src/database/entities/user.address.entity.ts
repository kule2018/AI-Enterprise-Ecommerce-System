import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 收货地址 */
@Entity('user_address')
export class Address extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 64 })
  receiverName: string;

  @Column({ type: 'varchar', length: 32 })
  receiverPhone: string;

  @Column({ type: 'varchar', length: 32 })
  province: string;

  @Column({ type: 'varchar', length: 32 })
  city: string;

  @Column({ type: 'varchar', length: 32 })
  district: string;

  @Column({ type: 'varchar', length: 256 })
  detailAddress: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  tag: string | null;

  @Column({ type: 'boolean', default: false })
  isDefault: boolean;
}
