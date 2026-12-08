import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../common/utils/transformers';

export type AccountType =
  | 'CASH'
  | 'WECHAT'
  | 'ALIPAY'
  | 'BANK'
  | 'CREDIT'
  | 'OTHER';

/**
 * 资产与负债账户实体：管理现金、微信、支付宝、银行卡及信用卡/花呗余额，支撑净资产核算
 */
@Entity('accounts')
export class AccountEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Index()
  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId: string;

  @Column({ type: 'varchar', length: 64 })
  name: string;

  @Column({ type: 'varchar', length: 20, default: 'CASH' })
  type: AccountType;

  @Column({ type: 'varchar', length: 32, default: '💳' })
  icon: string;

  @Column({ type: 'varchar', length: 16, default: '#4F8EF7' })
  color: string;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  balance: number;

  @Column({ name: 'include_in_net_worth', type: 'boolean', default: true })
  includeInNetWorth: boolean;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @Column({ name: 'is_archived', type: 'boolean', default: false })
  isArchived: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
