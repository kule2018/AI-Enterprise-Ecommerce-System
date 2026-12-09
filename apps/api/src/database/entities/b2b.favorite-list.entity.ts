import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 常购清单 / 复购（文档 11.2） */
@Entity('b2b_favorite_list')
export class FavoriteList extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  userId: string;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  /** 周期性采购配置 JSON：{"cycle":"WEEK","nextDate":"2026-01-01"} */
  @Column({ type: 'text', nullable: true })
  cycleConfig: string | null;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
