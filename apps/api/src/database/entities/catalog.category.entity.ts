import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** 商品类目（树形多级） */
@Entity('catalog_category')
export class Category extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  parentId: string | null;

  @Column({ type: 'varchar', length: 128 })
  name: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  code: string | null;

  @Column({ type: 'int', default: 0 })
  level: number;

  @Column({ type: 'int', default: 0 })
  sort: number;

  @Column({ type: 'varchar', length: 256, nullable: true })
  icon: string | null;

  /** 类目绑定的属性模板（JSON），SKU 规格从模板派生 */
  @Column({ type: 'text', nullable: true })
  attributeTemplate: string | null;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: string;
}
