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
  Post,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { DataSource, In, Repository } from 'typeorm';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { fromCents, toCents } from '../../common/utils/transformers';
import {
  AccountEntity,
  SavingsGoalEntity,
  SavingsRecordEntity,
  SavingsRecordType,
  UserEntity,
} from '../../entities';
import { CoupleContextService } from '../couples/couple-context.service';
import { CouplesModule } from '../couples/couples.module';

export class CreateSavingsGoalDto {
  @IsString({ message: '请输入心愿名称' })
  @IsNotEmpty({ message: '心愿名称不能为空' })
  @MaxLength(80)
  name: string;

  @Type(() => Number)
  @IsNumber({}, { message: '请输入有效的目标金额' })
  @Min(1, { message: '目标金额至少为 1 元' })
  targetAmount: number;

  @IsOptional()
  @IsString()
  icon?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsString()
  deadline?: string;
}

export class OperateSavingsDto {
  @IsIn(['DEPOSIT', 'WITHDRAW'], { message: '存取类型不正确' })
  type: SavingsRecordType;

  @Type(() => Number)
  @IsNumber({}, { message: '请输入有效的金额' })
  @Min(0.01, { message: '存取金额必须大于 0' })
  amount: number;

  @IsOptional()
  @IsString()
  accountId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

/**
 * 情侣共同存钱罐服务：管理共同心愿目标、双方存取记录及双方各自贡献比例
 */
@Injectable()
export class SavingsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly coupleContext: CoupleContextService,
    @InjectRepository(SavingsGoalEntity)
    private readonly goalRepo: Repository<SavingsGoalEntity>,
    @InjectRepository(SavingsRecordEntity)
    private readonly recordRepo: Repository<SavingsRecordEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
  ) {}

  /**
   * 查询当前情侣空间（或未绑定时本人）的所有存钱罐及各自存入贡献
   */
  async listGoals(userId: string) {
    const { coupleSpace } = await this.coupleContext.getContext(userId);
    const goals = coupleSpace
      ? await this.goalRepo.find({
          where: { coupleSpaceId: String(coupleSpace.id) },
          order: { createdAt: 'DESC', id: 'DESC' },
        })
      : await this.goalRepo.find({
          where: { ownerUserId: String(userId) },
          order: { createdAt: 'DESC', id: 'DESC' },
        });

    if (goals.length === 0) {
      return [];
    }

    const goalIds = goals.map((g) => String(g.id));
    const records = await this.recordRepo.find({
      where: { goalId: In(goalIds) },
      order: { createdAt: 'DESC', id: 'DESC' },
    });

    const userIds = Array.from(new Set(records.map((r) => String(r.userId))));
    const users = userIds.length
      ? await this.userRepo.find({ where: { id: In(userIds) } })
      : [];
    const userMap = new Map(users.map((u) => [String(u.id), u]));

    return goals.map((g) => {
      const gid = String(g.id);
      const gRecords = records.filter((r) => String(r.goalId) === gid);

      // 统计每位成员在该存钱罐中的净存入贡献
      const contribMap = new Map<string, number>();
      for (const r of gRecords) {
        const uid = String(r.userId);
        const delta = r.type === 'DEPOSIT' ? toCents(r.amount) : -toCents(r.amount);
        contribMap.set(uid, (contribMap.get(uid) || 0) + delta);
      }

      const contributions = Array.from(contribMap.entries()).map(
        ([uid, cents]) => ({
          userId: uid,
          nickname: userMap.get(uid)?.nickname || '成员',
          netAmount: fromCents(Math.max(0, cents)),
        }),
      );

      const progressPercent =
        g.targetAmount > 0
          ? Math.min(
              100,
              Math.round((g.currentAmount / g.targetAmount) * 1000) / 10,
            )
          : 0;

      return {
        ...g,
        id: gid,
        coupleSpaceId: g.coupleSpaceId ? String(g.coupleSpaceId) : null,
        ownerUserId: String(g.ownerUserId),
        progressPercent,
        contributions,
        recentRecords: gRecords.slice(0, 15).map((r) => ({
          id: String(r.id),
          goalId: String(r.goalId),
          userId: String(r.userId),
          nickname: userMap.get(String(r.userId))?.nickname || '成员',
          type: r.type,
          amount: r.amount,
          note: r.note,
          createdAt: r.createdAt,
        })),
      };
    });
  }

  /**
   * 创建新的共同心愿存钱罐
   */
  async createGoal(userId: string, dto: CreateSavingsGoalDto) {
    const cleanName = dto.name.trim();
    if (!cleanName) {
      throw new BadRequestException('心愿名称不能为空');
    }
    const { coupleSpace } = await this.coupleContext.getContext(userId);
    const goal = this.goalRepo.create({
      coupleSpaceId: coupleSpace ? String(coupleSpace.id) : null,
      ownerUserId: String(userId),
      name: cleanName,
      targetAmount: dto.targetAmount,
      currentAmount: 0,
      icon: dto.icon || '🏖️',
      color: dto.color || '#FF7A59',
      deadline: dto.deadline?.trim() || null,
      status: 'ACTIVE',
    });
    await this.goalRepo.save(goal);
    return this.listGoals(userId);
  }

  /**
   * 向存钱罐存入或取出资金（若传入本人资金账户 ID，则在事务内同步扣减或退回账户余额）
   */
  async operate(userId: string, goalId: string, dto: OperateSavingsDto) {
    const { coupleSpace } = await this.coupleContext.getContext(userId);

    await this.dataSource.transaction(async (manager) => {
      const goal = await manager.findOne(SavingsGoalEntity, {
        where: { id: String(goalId) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!goal) {
        throw new NotFoundException('未找到该存钱罐');
      }

      const canAccess =
        String(goal.ownerUserId) === String(userId) ||
        (coupleSpace &&
          goal.coupleSpaceId &&
          String(goal.coupleSpaceId) === String(coupleSpace.id));
      if (!canAccess) {
        throw new BadRequestException('无权操作该存钱罐');
      }

      const amountCents = toCents(dto.amount);
      const currentCents = toCents(goal.currentAmount);

      if (dto.type === 'WITHDRAW' && amountCents > currentCents) {
        throw new BadRequestException('取出金额不能超过存钱罐当前已存总额');
      }

      if (dto.accountId) {
        const acc = await manager.findOne(AccountEntity, {
          where: { id: String(dto.accountId), userId: String(userId) },
          lock: { mode: 'pessimistic_write' },
        });
        if (!acc) {
          throw new BadRequestException('关联扣款的资金账户不存在');
        }
        // 存入存钱罐从活期账户划出；从存钱罐取出则回流至活期账户
        const delta = dto.type === 'DEPOSIT' ? -amountCents : amountCents;
        acc.balance = fromCents(toCents(acc.balance) + delta);
        await manager.save(AccountEntity, acc);
      }

      const nextCents =
        dto.type === 'DEPOSIT'
          ? currentCents + amountCents
          : currentCents - amountCents;

      goal.currentAmount = fromCents(nextCents);
      goal.status =
        nextCents >= toCents(goal.targetAmount) ? 'COMPLETED' : 'ACTIVE';
      await manager.save(SavingsGoalEntity, goal);

      const rec = manager.create(SavingsRecordEntity, {
        goalId: String(goal.id),
        userId: String(userId),
        type: dto.type,
        amount: dto.amount,
        accountId: dto.accountId ? String(dto.accountId) : null,
        note: dto.note?.trim() || '',
      });
      await manager.save(SavingsRecordEntity, rec);
    });

    return this.listGoals(userId);
  }

  /**
   * 删除存钱罐目标及其存取记录
   */
  async removeGoal(userId: string, goalId: string) {
    const { coupleSpace } = await this.coupleContext.getContext(userId);
    const goal = await this.goalRepo.findOne({ where: { id: String(goalId) } });
    if (!goal) {
      return { deleted: true };
    }
    const canDelete =
      String(goal.ownerUserId) === String(userId) ||
      (coupleSpace &&
        goal.coupleSpaceId &&
        String(goal.coupleSpaceId) === String(coupleSpace.id));
    if (!canDelete) {
      throw new BadRequestException('无权删除该存钱罐');
    }
    await this.recordRepo.delete({ goalId: String(goalId) });
    await this.goalRepo.remove(goal);
    return this.listGoals(userId);
  }
}

@Controller('savings')
export class SavingsController {
  constructor(private readonly savingsService: SavingsService) {}

  @Get()
  list(@CurrentUser() user: AuthUserPayload) {
    return this.savingsService.listGoals(user.userId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CreateSavingsGoalDto,
  ) {
    return this.savingsService.createGoal(user.userId, dto);
  }

  @Post(':id/records')
  operate(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: OperateSavingsDto,
  ) {
    return this.savingsService.operate(user.userId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.savingsService.removeGoal(user.userId, id);
  }
}

@Module({
  imports: [
    CouplesModule,
    TypeOrmModule.forFeature([
      SavingsGoalEntity,
      SavingsRecordEntity,
      AccountEntity,
      UserEntity,
    ]),
  ],
  controllers: [SavingsController],
  providers: [SavingsService],
})
export class SavingsModule {}
