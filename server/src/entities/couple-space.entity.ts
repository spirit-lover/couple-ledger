import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type CoupleSpaceStatus = 'ACTIVE' | 'UNBOUND';

/**
 * 情侣空间实体：记录双人一对一绑定关系、恋爱纪念日及空间生命周期状态
 */
@Entity('couple_spaces')
export class CoupleSpaceEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Index()
  @Column({ name: 'user_a_id', type: 'bigint', unsigned: true })
  userAId: string;

  @Index()
  @Column({ name: 'user_b_id', type: 'bigint', unsigned: true })
  userBId: string;

  @Column({ name: 'space_name', type: 'varchar', length: 64, default: '我们的共同账本' })
  spaceName: string;

  @Column({ name: 'anniversary_date', type: 'varchar', length: 16, nullable: true })
  anniversaryDate: string | null;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: CoupleSpaceStatus;

  @Column({ name: 'unbound_at', type: 'datetime', nullable: true })
  unboundAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
