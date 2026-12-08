import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import {
  TransactionOwnership,
  TransactionType,
} from '../../../entities/transaction.entity';

export type ViewScope = 'mine' | 'partner' | 'all';

export class CreateTransactionDto {
  @IsIn(['EXPENSE', 'INCOME', 'TRANSFER', 'REFUND'], {
    message: '不支持的记账类型',
  })
  type: TransactionType;

  @Type(() => Number)
  @IsNumber({}, { message: '请输入有效的账单金额' })
  @Min(0.01, { message: '账单金额必须大于 0' })
  amount: number;

  @IsOptional()
  @IsString({ message: '分类 ID 格式不正确' })
  categoryId?: string | null;

  @IsString({ message: '请选择资金账户' })
  @IsNotEmpty({ message: '资金账户不能为空' })
  accountId: string;

  @IsOptional()
  @IsString({ message: '转入目标账户 ID 格式不正确' })
  targetAccountId?: string | null;

  @IsOptional()
  @IsString({ message: '关联原账单 ID 格式不正确' })
  relatedTransactionId?: string | null;

  @IsOptional()
  @IsIn(['PERSONAL', 'SHARED'], { message: '消费归属类型无效' })
  ownership?: TransactionOwnership;

  @IsOptional()
  @IsBoolean()
  needAa?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: '个人承担金额格式无效' })
  @Min(0, { message: '个人承担金额不能小于 0' })
  payerShareAmount?: number | null;

  @IsOptional()
  @IsBoolean()
  isPrivate?: boolean;

  @IsOptional()
  @IsString({ message: '记账时间格式不正确' })
  occurredAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500, { message: '备注最多不能超过 500 个字符' })
  note?: string;

  @IsOptional()
  @IsArray()
  tags?: string[];

  @IsOptional()
  @IsArray()
  images?: string[];
}

export class UpdateTransactionDto {
  @IsOptional()
  @IsIn(['EXPENSE', 'INCOME', 'TRANSFER', 'REFUND'])
  type?: TransactionType;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: '请输入有效的账单金额' })
  @Min(0.01, { message: '账单金额必须大于 0' })
  amount?: number;

  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @IsOptional()
  @IsString()
  accountId?: string;

  @IsOptional()
  @IsString()
  targetAccountId?: string | null;

  @IsOptional()
  @IsIn(['PERSONAL', 'SHARED'])
  ownership?: TransactionOwnership;

  @IsOptional()
  @IsBoolean()
  needAa?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  payerShareAmount?: number | null;

  @IsOptional()
  @IsBoolean()
  isPrivate?: boolean;

  @IsOptional()
  @IsString()
  occurredAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsArray()
  tags?: string[];

  @IsOptional()
  @IsArray()
  images?: string[];
}

export class QueryTransactionsDto {
  @IsOptional()
  @IsIn(['mine', 'partner', 'all'])
  viewScope?: ViewScope;

  @IsOptional()
  @IsString()
  yearMonth?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsIn(['EXPENSE', 'INCOME', 'TRANSFER', 'REFUND'])
  type?: TransactionType;

  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsString()
  accountId?: string;

  @IsOptional()
  @IsIn(['PERSONAL', 'SHARED'])
  ownership?: TransactionOwnership;

  @IsOptional()
  @IsString()
  keyword?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  minAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxAmount?: number;
}
