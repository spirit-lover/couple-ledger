import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../common/utils/transformers';

/**
 * AA 共同消费平账结算单实体：记录每次一键平账的净差额方向、涵盖账单笔数与共同消费总额
 */
@Entity('settlements')
export class SettlementEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Index()
  @Column({ name: 'couple_space_id', type: 'bigint', unsigned: true })
  coupleSpaceId: string;

  @Column({ name: 'from_user_id', type: 'bigint', unsigned: true, nullable: true })
  fromUserId: string | null;

  @Column({ name: 'to_user_id', type: 'bigint', unsigned: true, nullable: true })
  toUserId: string | null;

  @Column({
    name: 'net_amount',
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  netAmount: number;

  @Column({
    name: 'total_shared_amount',
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  totalSharedAmount: number;

  @Column({ name: 'transaction_count', type: 'int', default: 0 })
  transactionCount: number;

  @Column({ type: 'varchar', length: 255, default: '' })
  note: string;

  @Column({ name: 'created_by_user_id', type: 'bigint', unsigned: true })
  createdByUserId: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
