import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../common/utils/transformers';

export type TransactionType = 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'REFUND';
export type TransactionOwnership = 'PERSONAL' | 'SHARED';
export type ExternalBillSource = 'WECHAT' | 'ALIPAY' | 'RECURRING';

/**
 * 账单核心流水实体：涵盖收支、账户互转、关联退款、个人/共同归属、AA垫付份额、惊喜私密隔离及第三方导入单号
 */
@Entity('transactions')
@Index(['userId', 'occurredAt'])
@Index(['coupleSpaceId', 'occurredAt'])
export class TransactionEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId: string;

  @Column({ name: 'couple_space_id', type: 'bigint', unsigned: true, nullable: true })
  coupleSpaceId: string | null;

  @Column({ type: 'varchar', length: 16 })
  type: TransactionType;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  @Column({ name: 'category_id', type: 'bigint', unsigned: true, nullable: true })
  categoryId: string | null;

  @Column({ name: 'account_id', type: 'bigint', unsigned: true })
  accountId: string;

  @Column({ name: 'target_account_id', type: 'bigint', unsigned: true, nullable: true })
  targetAccountId: string | null;

  @Column({ name: 'related_transaction_id', type: 'bigint', unsigned: true, nullable: true })
  relatedTransactionId: string | null;

  @Column({
    name: 'refunded_amount',
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  refundedAmount: number;

  @Column({ type: 'varchar', length: 16, default: 'PERSONAL' })
  ownership: TransactionOwnership;

  @Column({ name: 'need_aa', type: 'boolean', default: false })
  needAa: boolean;

  @Column({
    name: 'payer_share_amount',
    type: 'decimal',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  payerShareAmount: number | null;

  @Index()
  @Column({ name: 'settlement_id', type: 'bigint', unsigned: true, nullable: true })
  settlementId: string | null;

  @Column({ name: 'is_private', type: 'boolean', default: false })
  isPrivate: boolean;

  @Column({ name: 'occurred_at', type: 'datetime' })
  occurredAt: Date;

  @Column({ type: 'varchar', length: 500, default: '' })
  note: string;

  @Column({ type: 'simple-json', nullable: true })
  tags: string[] | null;

  @Column({ type: 'simple-json', nullable: true })
  images: string[] | null;

  @Column({ name: 'external_source', type: 'varchar', length: 20, nullable: true })
  externalSource: ExternalBillSource | null;

  @Index()
  @Column({ name: 'external_trade_no', type: 'varchar', length: 128, nullable: true })
  externalTradeNo: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
