import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/**
 * 账单表情点赞互动实体：每位用户对同一笔可见账单保持单一最新表情反应（再次点击相同表情即取消）
 */
@Entity('transaction_reactions')
@Unique(['transactionId', 'userId'])
export class TransactionReactionEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Index()
  @Column({ name: 'transaction_id', type: 'bigint', unsigned: true })
  transactionId: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId: string;

  @Column({ type: 'varchar', length: 16 })
  emoji: string;

  @Column({ name: 'is_read', type: 'boolean', default: false })
  isRead: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

/**
 * 账单留言评论实体：支持情侣间对单笔账单展开轻量互动讨论，并记录账单主人已读状态
 */
@Entity('transaction_comments')
export class TransactionCommentEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Index()
  @Column({ name: 'transaction_id', type: 'bigint', unsigned: true })
  transactionId: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId: string;

  @Column({ type: 'varchar', length: 300 })
  content: string;

  @Column({ name: 'is_read', type: 'boolean', default: false })
  isRead: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
