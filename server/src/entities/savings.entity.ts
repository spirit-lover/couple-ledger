import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../common/utils/transformers';

export type SavingsGoalStatus = 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
export type SavingsRecordType = 'DEPOSIT' | 'WITHDRAW';

/**
 * 情侣共同存钱罐/心愿目标实体：支持双人共同设立心愿基金并追踪双方贡献进度
 */
@Entity('savings_goals')
export class SavingsGoalEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Index()
  @Column({ name: 'couple_space_id', type: 'bigint', unsigned: true, nullable: true })
  coupleSpaceId: string | null;

  @Index()
  @Column({ name: 'owner_user_id', type: 'bigint', unsigned: true })
  ownerUserId: string;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({
    name: 'target_amount',
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  targetAmount: number;

  @Column({
    name: 'current_amount',
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  currentAmount: number;

  @Column({ type: 'varchar', length: 32, default: '🎯' })
  icon: string;

  @Column({ type: 'varchar', length: 16, default: '#FF7A59' })
  color: string;

  @Column({ type: 'varchar', length: 16, nullable: true })
  deadline: string | null;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: SavingsGoalStatus;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

/**
 * 存钱罐存取流水实体：记录每次存入/取出的操作人、金额及可选联动的资金账户
 */
@Entity('savings_records')
export class SavingsRecordEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Index()
  @Column({ name: 'goal_id', type: 'bigint', unsigned: true })
  goalId: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId: string;

  @Column({ type: 'varchar', length: 16, default: 'DEPOSIT' })
  type: SavingsRecordType;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  @Column({ name: 'account_id', type: 'bigint', unsigned: true, nullable: true })
  accountId: string | null;

  @Column({ type: 'varchar', length: 255, default: '' })
  note: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
