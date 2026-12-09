import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { UserStatus } from '../../common/constants/enums';

/** 用户（可为企业采购方、商家、平台运营、消费者） */
@Entity('iam_user')
export class User extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 64 })
  tenantId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  username: string;

  @Column({ type: 'varchar', length: 128 })
  nickname: string;

  @Column({ type: 'varchar', length: 255 })
  password: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  orgId: string | null;

  /** 角色 id 列表（JSON 字符串），多角色取并集 */
  @Column({ type: 'text', default: '[]' })
  roleIds: string;

  /** 用户类型：CONSUMER / BUYER / MERCHANT / OPERATOR / ADMIN */
  @Column({ type: 'varchar', length: 16, default: 'CONSUMER' })
  userType: string;

  @Column({ type: 'varchar', length: 16, default: UserStatus.ACTIVE })
  status: UserStatus;

  @Column({ type: 'datetime', nullable: true })
  lastLoginAt: Date | null;

  @Column({ type: 'int', default: 0 })
  loginFailCount: number;

  @Column({ type: 'datetime', nullable: true })
  lockedUntil: Date | null;

  /** 授信额度（分），B2B 企业采购使用 */
  @Column({ type: 'bigint', default: 0 })
  creditLimit: string;

  /** 已用授信额度（分） */
  @Column({ type: 'bigint', default: 0 })
  creditUsed: string;

  /** 账户余额（分），余额支付渠道使用 */
  @Column({ type: 'bigint', default: 0 })
  balance: string;

  /** 会员等级（0 普通会员，数字越大等级越高） */
  @Column({ type: 'int', default: 0 })
  memberLevel: number;
}
