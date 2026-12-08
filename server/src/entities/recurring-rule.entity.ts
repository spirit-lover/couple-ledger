import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../common/utils/transformers';
import { TransactionOwnership } from './transaction.entity';

export type RecurringFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';

/**
 * 周期自动记账规则实体：配置房租、固定会员订阅、每月工资等定期自动生成流水规则
 */
@Entity('recurring_rules')
export class RecurringRuleEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Index()
  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId: string;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ type: 'varchar', length: 16 })
  type: 'EXPENSE' | 'INCOME';

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  @Column({ name: 'category_id', type: 'bigint', unsigned: true })
  categoryId: string;

  @Column({ name: 'account_id', type: 'bigint', unsigned: true })
  accountId: string;

  @Column({ type: 'varchar', length: 16, default: 'PERSONAL' })
  ownership: TransactionOwnership;

  @Column({ name: 'need_aa', type: 'boolean', default: false })
  needAa: boolean;

  @Column({ type: 'varchar', length: 16, default: 'MONTHLY' })
  frequency: RecurringFrequency;

  @Column({ name: 'day_of_week', type: 'int', nullable: true })
  dayOfWeek: number | null;

  @Column({ name: 'day_of_month', type: 'int', nullable: true })
  dayOfMonth: number | null;

  @Index()
  @Column({ name: 'next_run_date', type: 'varchar', length: 16 })
  nextRunDate: string;

  @Column({ name: 'last_run_date', type: 'varchar', length: 16, nullable: true })
  lastRunDate: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'varchar', length: 255, default: '' })
  note: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
