import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Repository } from 'typeorm';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { fromCents, toCents } from '../../common/utils/transformers';
import { AccountEntity, AccountType } from '../../entities';

const ACCOUNT_TYPES: AccountType[] = [
  'CASH',
  'WECHAT',
  'ALIPAY',
  'BANK',
  'CREDIT',
  'OTHER',
];

export class CreateAccountDto {
  @IsString({ message: '请输入账户名称' })
  @IsNotEmpty({ message: '账户名称不能为空' })
  @MaxLength(64, { message: '账户名称不能超过 64 个字符' })
  name: string;

  @IsIn(ACCOUNT_TYPES, { message: '不支持的账户类型' })
  type: AccountType;

  @IsOptional()
  @IsString()
  icon?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsNumber({}, { message: '账户余额必须为有效数字' })
  balance?: number;

  @IsOptional()
  @IsBoolean()
  includeInNetWorth?: boolean;
}

export class UpdateAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(64, { message: '账户名称不能超过 64 个字符' })
  name?: string;

  @IsOptional()
  @IsIn(ACCOUNT_TYPES, { message: '不支持的账户类型' })
  type?: AccountType;

  @IsOptional()
  @IsString()
  icon?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsNumber({}, { message: '校准余额必须为有效数字' })
  balance?: number;

  @IsOptional()
  @IsBoolean()
  includeInNetWorth?: boolean;
}

/**
 * 多资产账户服务：管理用户个人资金账户、余额校准及总资产/总负债/净资产汇总核算
 */
@Injectable()
export class AccountsService {
  constructor(
    @InjectRepository(AccountEntity)
    private readonly accountRepo: Repository<AccountEntity>,
  ) {}

  /**
   * 查询用户所有未归档账户并汇总计算总资产、总负债与净资产（以分为单位累加避免浮点误差）
   */
  async listWithSummary(userId: string) {
    const list = await this.accountRepo.find({
      where: { userId: String(userId), isArchived: false },
      order: { sortOrder: 'ASC', id: 'ASC' },
    });

    let totalAssetsCents = 0;
    let totalLiabilitiesCents = 0;
    let netWorthCents = 0;

    for (const acc of list) {
      const cents = toCents(acc.balance);
      if (acc.includeInNetWorth) {
        netWorthCents += cents;
        if (cents >= 0) {
          totalAssetsCents += cents;
        } else {
          totalLiabilitiesCents += Math.abs(cents);
        }
      }
    }

    return {
      summary: {
        totalAssets: fromCents(totalAssetsCents),
        totalLiabilities: fromCents(totalLiabilitiesCents),
        netWorth: fromCents(netWorthCents),
      },
      accounts: list.map((item) => ({
        ...item,
        id: String(item.id),
        userId: String(item.userId),
      })),
    };
  }

  /**
   * 创建新的资金或信用账户
   */
  async create(userId: string, dto: CreateAccountDto) {
    const cleanName = dto.name.trim();
    if (!cleanName) {
      throw new BadRequestException('账户名称不能为空');
    }
    const count = await this.accountRepo.count({
      where: { userId: String(userId) },
    });
    const entity = this.accountRepo.create({
      userId: String(userId),
      name: cleanName,
      type: dto.type,
      icon: dto.icon || '💳',
      color: dto.color || '#4F8EF7',
      balance: dto.balance ?? 0,
      includeInNetWorth: dto.includeInNetWorth ?? true,
      sortOrder: count + 1,
      isArchived: false,
    });
    const saved = await this.accountRepo.save(entity);
    return { ...saved, id: String(saved.id), userId: String(saved.userId) };
  }

  /**
   * 更新账户信息或手动校准余额
   */
  async update(userId: string, accountId: string, dto: UpdateAccountDto) {
    const acc = await this.accountRepo.findOne({
      where: { id: String(accountId), userId: String(userId) },
    });
    if (!acc) {
      throw new NotFoundException('未找到对应资金账户');
    }
    if (dto.name !== undefined && dto.name.trim()) {
      acc.name = dto.name.trim();
    }
    if (dto.type !== undefined) {
      acc.type = dto.type;
    }
    if (dto.icon !== undefined) {
      acc.icon = dto.icon;
    }
    if (dto.color !== undefined) {
      acc.color = dto.color;
    }
    if (dto.balance !== undefined) {
      acc.balance = dto.balance;
    }
    if (dto.includeInNetWorth !== undefined) {
      acc.includeInNetWorth = dto.includeInNetWorth;
    }
    const saved = await this.accountRepo.save(acc);
    return { ...saved, id: String(saved.id), userId: String(saved.userId) };
  }

  /**
   * 软归档账户（保留历史流水关联完整性，且保证至少留有 1 个可用账户）
   */
  async archive(userId: string, accountId: string) {
    const activeCount = await this.accountRepo.count({
      where: { userId: String(userId), isArchived: false },
    });
    if (activeCount <= 1) {
      throw new BadRequestException('至少需要保留一个可用资金账户');
    }
    const acc = await this.accountRepo.findOne({
      where: { id: String(accountId), userId: String(userId) },
    });
    if (!acc) {
      throw new NotFoundException('未找到对应资金账户');
    }
    acc.isArchived = true;
    await this.accountRepo.save(acc);
    return { archived: true };
  }
}

/**
 * 资产账户控制器
 */
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Get()
  list(@CurrentUser() user: AuthUserPayload) {
    return this.accountsService.listWithSummary(user.userId);
  }

  @Post()
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateAccountDto) {
    return this.accountsService.create(user.userId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateAccountDto,
  ) {
    return this.accountsService.update(user.userId, id, dto);
  }

  @Delete(':id')
  archive(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.accountsService.archive(user.userId, id);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([AccountEntity])],
  controllers: [AccountsController],
  providers: [AccountsService],
  exports: [AccountsService],
})
export class AccountsModule {}
