import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { LessThanOrEqual, Repository } from 'typeorm';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import {
  RecurringFrequency,
  RecurringRuleEntity,
  TransactionOwnership,
} from '../../entities';
import { TransactionsModule } from '../transactions/transactions.module';
import { TransactionsService } from '../transactions/transactions.service';

export class CreateRecurringRuleDto {
  @IsString({ message: '请输入周期账单名称' })
  @IsNotEmpty({ message: '周期账单名称不能为空' })
  @MaxLength(80)
  name: string;

  @IsIn(['EXPENSE', 'INCOME'], { message: '类型仅支持支出或收入' })
  type: 'EXPENSE' | 'INCOME';

  @Type(() => Number)
  @IsNumber({}, { message: '请输入有效金额' })
  @Min(0.01, { message: '金额必须大于 0' })
  amount: number;

  @IsString({ message: '请选择收支分类' })
  @IsNotEmpty({ message: '分类不能为空' })
  categoryId: string;

  @IsOptional()
  @IsIn(['PERSONAL', 'SHARED'])
  ownership?: TransactionOwnership;

  @IsOptional()
  @IsBoolean()
  needAa?: boolean;

  @IsIn(['DAILY', 'WEEKLY', 'MONTHLY'], { message: '周期频率不支持' })
  frequency: RecurringFrequency;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  dayOfWeek?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  dayOfMonth?: number;

  @IsOptional()
  @IsString()
  nextRunDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class UpdateRecurringRuleDto {
  @IsOptional()
  @IsString({ message: '请输入周期账单名称' })
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsIn(['EXPENSE', 'INCOME'], { message: '类型仅支持支出或收入' })
  type?: 'EXPENSE' | 'INCOME';

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: '请输入有效金额' })
  @Min(0.01, { message: '金额必须大于 0' })
  amount?: number;

  @IsOptional()
  @IsString({ message: '请选择收支分类' })
  categoryId?: string;

  @IsOptional()
  @IsIn(['PERSONAL', 'SHARED'])
  ownership?: TransactionOwnership;

  @IsOptional()
  @IsBoolean()
  needAa?: boolean;

  @IsOptional()
  @IsIn(['DAILY', 'WEEKLY', 'MONTHLY'], { message: '周期频率不支持' })
  frequency?: RecurringFrequency;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ToggleRecurringDto {
  @IsBoolean()
  isActive: boolean;
}

/**
 * 周期自动记账服务：管理房租、会员订阅、固定薪资等周期规则，并通过定时任务自动落库
 */
@Injectable()
export class RecurringService {
  private readonly logger = new Logger(RecurringService.name);

  constructor(
    @InjectRepository(RecurringRuleEntity)
    private readonly ruleRepo: Repository<RecurringRuleEntity>,
    private readonly transactionsService: TransactionsService,
  ) {}

  /**
   * 根据当前执行基准日与周期频率推算下一次执行日期（YYYY-MM-DD），兼容月末短月自动截断
   */
  computeNextDate(
    baseDateStr: string,
    frequency: RecurringFrequency,
    dayOfMonth?: number | null,
  ): string {
    const [y, m, d] = baseDateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);

    if (frequency === 'DAILY') {
      dt.setDate(dt.getDate() + 1);
    } else if (frequency === 'WEEKLY') {
      dt.setDate(dt.getDate() + 7);
    } else {
      const targetMonthIndex = dt.getMonth() + 1;
      const targetYear = dt.getFullYear() + Math.floor(targetMonthIndex / 12);
      const normalizedMonth = targetMonthIndex % 12;
      const maxDayInMonth = new Date(
        targetYear,
        normalizedMonth + 1,
        0,
      ).getDate();
      const desiredDay = Math.min(dayOfMonth || d, maxDayInMonth);
      return `${targetYear}-${String(normalizedMonth + 1).padStart(2, '0')}-${String(desiredDay).padStart(2, '0')}`;
    }

    const ny = dt.getFullYear();
    const nm = String(dt.getMonth() + 1).padStart(2, '0');
    const nd = String(dt.getDate()).padStart(2, '0');
    return `${ny}-${nm}-${nd}`;
  }

  async list(userId: string) {
    const items = await this.ruleRepo.find({
      where: { userId: String(userId) },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    return items.map((r) => ({
      ...r,
      id: String(r.id),
      userId: String(r.userId),
      categoryId: String(r.categoryId),
    }));
  }

  async create(userId: string, dto: CreateRecurringRuleDto) {
    const cleanName = dto.name.trim();
    if (!cleanName) {
      throw new BadRequestException('周期账单名称不能为空');
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    const nextRunDate =
      dto.nextRunDate && /^\d{4}-\d{2}-\d{2}$/.test(dto.nextRunDate)
        ? dto.nextRunDate
        : todayStr;

    const entity = this.ruleRepo.create({
      userId: String(userId),
      name: cleanName,
      type: dto.type,
      amount: dto.amount,
      categoryId: String(dto.categoryId),
      ownership: dto.ownership || 'PERSONAL',
      needAa: Boolean(dto.needAa),
      frequency: dto.frequency,
      dayOfWeek: dto.dayOfWeek ?? null,
      dayOfMonth: dto.dayOfMonth ?? Number(nextRunDate.slice(8, 10)),
      nextRunDate,
      lastRunDate: null,
      isActive: true,
      note: dto.note?.trim() || cleanName,
    });
    await this.ruleRepo.save(entity);
    return this.list(userId);
  }

  /**
   * 修改已有周期记账规则的名称、类型、金额、分类、频率或归属
   */
  async update(userId: string, id: string, dto: UpdateRecurringRuleDto) {
    const rule = await this.ruleRepo.findOne({
      where: { id: String(id), userId: String(userId) },
    });
    if (!rule) {
      throw new NotFoundException('未找到该周期记账规则');
    }
    if (dto.name !== undefined && dto.name.trim()) {
      rule.name = dto.name.trim();
    }
    if (dto.type !== undefined) {
      rule.type = dto.type;
    }
    if (dto.amount !== undefined) {
      rule.amount = dto.amount;
    }
    if (dto.categoryId !== undefined && dto.categoryId.trim()) {
      rule.categoryId = String(dto.categoryId);
    }
    if (dto.ownership !== undefined) {
      rule.ownership = dto.ownership;
    }
    if (dto.needAa !== undefined) {
      rule.needAa = Boolean(dto.needAa);
    }
    if (dto.frequency !== undefined) {
      rule.frequency = dto.frequency;
    }
    if (dto.note !== undefined) {
      rule.note = dto.note.trim();
    }
    await this.ruleRepo.save(rule);
    return this.list(userId);
  }

  async toggle(userId: string, id: string, isActive: boolean) {
    const rule = await this.ruleRepo.findOne({
      where: { id: String(id), userId: String(userId) },
    });
    if (!rule) {
      throw new NotFoundException('未找到该周期记账规则');
    }
    rule.isActive = isActive;
    await this.ruleRepo.save(rule);
    return this.list(userId);
  }

  async remove(userId: string, id: string) {
    const rule = await this.ruleRepo.findOne({
      where: { id: String(id), userId: String(userId) },
    });
    if (!rule) {
      throw new NotFoundException('未找到该周期记账规则');
    }
    await this.ruleRepo.remove(rule);
    return this.list(userId);
  }

  /**
   * 立即执行单条周期规则生成一笔真实账单并推进 nextRunDate
   */
  async executeSingleRule(rule: RecurringRuleEntity) {
    await this.transactionsService.create(String(rule.userId), {
      type: rule.type,
      amount: rule.amount,
      categoryId: String(rule.categoryId),
      ownership: rule.ownership,
      needAa: rule.needAa,
      note: `[周期记账] ${rule.note || rule.name}`,
      tags: ['周期入账'],
    });

    const todayStr = new Date().toISOString().slice(0, 10);
    const baseDate = rule.nextRunDate <= todayStr ? todayStr : rule.nextRunDate;
    rule.lastRunDate = todayStr;
    rule.nextRunDate = this.computeNextDate(
      baseDate,
      rule.frequency,
      rule.dayOfMonth,
    );
    await this.ruleRepo.save(rule);
  }

  /**
   * 手动触发执行本人某条周期记账规则
   */
  async runNow(userId: string, id: string) {
    const rule = await this.ruleRepo.findOne({
      where: { id: String(id), userId: String(userId) },
    });
    if (!rule) {
      throw new NotFoundException('未找到该周期记账规则');
    }
    await this.executeSingleRule(rule);
    return this.list(userId);
  }

  /**
   * 每小时定时巡检已到期的启用周期规则并自动入账
   */
  @Cron(CronExpression.EVERY_HOUR)
  async handleScheduledRules() {
    const todayStr = new Date().toISOString().slice(0, 10);
    const dueRules = await this.ruleRepo.find({
      where: {
        isActive: true,
        nextRunDate: LessThanOrEqual(todayStr),
      },
    });
    for (const rule of dueRules) {
      try {
        await this.executeSingleRule(rule);
      } catch (err) {
        this.logger.warn(
          `执行周期记账规则 ${rule.id} 失败: ${(err as Error).message}`,
        );
      }
    }
  }
}

@Controller('recurring')
export class RecurringController {
  constructor(private readonly recurringService: RecurringService) {}

  @Get()
  list(@CurrentUser() user: AuthUserPayload) {
    return this.recurringService.list(user.userId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CreateRecurringRuleDto,
  ) {
    return this.recurringService.create(user.userId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateRecurringRuleDto,
  ) {
    return this.recurringService.update(user.userId, id, dto);
  }

  @Patch(':id/toggle')
  toggle(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: ToggleRecurringDto,
  ) {
    return this.recurringService.toggle(user.userId, id, dto.isActive);
  }

  @Post(':id/run')
  runNow(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.recurringService.runNow(user.userId, id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.recurringService.remove(user.userId, id);
  }
}

@Module({
  imports: [
    TransactionsModule,
    TypeOrmModule.forFeature([RecurringRuleEntity]),
  ],
  controllers: [RecurringController],
  providers: [RecurringService],
})
export class RecurringModule {}
