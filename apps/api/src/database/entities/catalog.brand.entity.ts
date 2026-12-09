import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 品牌 */
@Entity('catalog_brand')
export class Brand extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  logo: string | null;

  @Column({ type: 'int', default: 0 })
  sort: number;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
