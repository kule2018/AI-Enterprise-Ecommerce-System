import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 物流轨迹 */
@Entity('ful_logistics_track')
export class LogisticsTrack extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  shipmentId: string;

  @Column({ type: 'varchar', length: 255 })
  context: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  location: string | null;

  @Column({ type: 'datetime' })
  occurredAt: Date;
}
