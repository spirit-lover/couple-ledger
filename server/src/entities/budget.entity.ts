import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../common/utils/transformers';

export type BudgetScope = 'PERSONAL' | 'COUPLE';

/**
 * 预算实体：支持个人月度预算与情侣空间共同月度预算（含总预算 categoryId=null 及分类子预算）
 */
@Entity('budgets')
@Index(['scope', 'userId', 'yearMonth'])
@Index(['scope', 'coupleSpaceId', 'yearMonth'])
export class BudgetEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'varchar', length: 16 })
  scope: BudgetScope;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true, nullable: true })
  userId: string | null;

  @Column({ name: 'couple_space_id', type: 'bigint', unsigned: true, nullable: true })
  coupleSpaceId: string | null;

  @Column({ name: 'year_month', type: 'varchar', length: 10 })
  yearMonth: string;

  @Column({ name: 'category_id', type: 'bigint', unsigned: true, nullable: true })
  categoryId: string | null;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
