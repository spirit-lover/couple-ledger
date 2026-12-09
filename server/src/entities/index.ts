export * from './user.entity';
export * from './couple-space.entity';
export * from './category.entity';
export * from './transaction.entity';
export * from './interaction.entity';
export * from './settlement.entity';
export * from './budget.entity';
export * from './recurring-rule.entity';

import { UserEntity } from './user.entity';
import { CoupleSpaceEntity } from './couple-space.entity';
import { CategoryEntity } from './category.entity';
import { TransactionEntity } from './transaction.entity';
import {
  TransactionReactionEntity,
  TransactionCommentEntity,
} from './interaction.entity';
import { SettlementEntity } from './settlement.entity';
import { BudgetEntity } from './budget.entity';
import { RecurringRuleEntity } from './recurring-rule.entity';

export const ALL_ENTITIES = [
  UserEntity,
  CoupleSpaceEntity,
  CategoryEntity,
  TransactionEntity,
  TransactionReactionEntity,
  TransactionCommentEntity,
  SettlementEntity,
  BudgetEntity,
  RecurringRuleEntity,
];
