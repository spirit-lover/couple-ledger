import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { In, Repository } from 'typeorm';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { fromCents, toCents } from '../../common/utils/transformers';
import {
  BudgetEntity,
  BudgetScope,
  CategoryEntity,
  TransactionEntity,
} from '../../entities';
import { CoupleContextService } from '../couples/couple-context.service';
import { CouplesModule } from '../couples/couples.module';

export class UpsertBudgetDto {
  @IsIn(['PERSONAL', 'COUPLE'], { message: '预算范围无效' })
  scope: BudgetScope;

  @IsString({ message: '预算月份格式不正确' })
  yearMonth: string;

  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @Type(() => Number)
  @IsNumber({}, { message: '请输入有效的预算金额' })
  @Min(0, { message: '预算金额不能小于 0' })
  amount: number;
}

/**
 * 预算管理服务：支持个人月度总预算/分类子预算及情侣共同预算，实时聚合已用进度与超支预警
 */
@Injectable()
export class BudgetsService {
  constructor(
    private readonly coupleContext: CoupleContextService,
    @InjectRepository(BudgetEntity)
    private readonly budgetRepo: Repository<BudgetEntity>,
    @InjectRepository(TransactionEntity)
    private readonly txRepo: Repository<TransactionEntity>,
    @InjectRepository(CategoryEntity)
    private readonly catRepo: Repository<CategoryEntity>,
  ) {}

  /**
   * 设置或更新指定月份与分类的预算额度
   */
  async upsert(userId: string, dto: UpsertBudgetDto) {
    if (!/^\d{4}-\d{2}$/.test(dto.yearMonth)) {
      throw new BadRequestException('月份格式必须为 YYYY-MM');
    }
    const { coupleSpace } = await this.coupleContext.getContext(userId);
    if (dto.scope === 'COUPLE' && !coupleSpace) {
      throw new BadRequestException('请先绑定伴侣后再设置情侣共同预算');
    }

    const categoryId = dto.categoryId ? String(dto.categoryId) : null;
    const qb = this.budgetRepo
      .createQueryBuilder('b')
      .where('b.scope = :scope AND b.year_month = :ym', {
        scope: dto.scope,
        ym: dto.yearMonth,
      });

    if (dto.scope === 'PERSONAL') {
      qb.andWhere('b.user_id = :uid', { uid: String(userId) });
    } else {
      qb.andWhere('b.couple_space_id = :sid', {
        sid: String(coupleSpace!.id),
      });
    }

    if (categoryId) {
      qb.andWhere('b.category_id = :cid', { cid: categoryId });
    } else {
      qb.andWhere('b.category_id IS NULL');
    }

    let entity = await qb.getOne();
    if (entity) {
      entity.amount = dto.amount;
    } else {
      entity = this.budgetRepo.create({
        scope: dto.scope,
        userId: dto.scope === 'PERSONAL' ? String(userId) : null,
        coupleSpaceId:
          dto.scope === 'COUPLE' ? String(coupleSpace!.id) : null,
        yearMonth: dto.yearMonth,
        categoryId,
        amount: dto.amount,
      });
    }
    await this.budgetRepo.save(entity);
    return this.getMonthlyOverview(userId, dto.yearMonth);
  }

  /**
   * 查询指定月份个人预算与情侣共同预算的使用进度、剩余额度及超支比例
   */
  async getMonthlyOverview(userId: string, yearMonth?: string) {
    const ym =
      yearMonth && /^\d{4}-\d{2}$/.test(yearMonth)
        ? yearMonth
        : new Date().toISOString().slice(0, 7);
    const [y, m] = ym.split('-').map(Number);
    const start = new Date(y, m - 1, 1, 0, 0, 0, 0);
    const end = new Date(y, m, 0, 23, 59, 59, 999);

    const { coupleSpace, partner } = await this.coupleContext.getContext(userId);

    const personalBudgets = await this.budgetRepo.find({
      where: { scope: 'PERSONAL', userId: String(userId), yearMonth: ym },
    });

    const coupleBudgets = coupleSpace
      ? await this.budgetRepo.find({
          where: {
            scope: 'COUPLE',
            coupleSpaceId: String(coupleSpace.id),
            yearMonth: ym,
          },
        })
      : [];

    // 拉取当月个人账单与情侣空间可见账单以计算实际净支出（均排除未揭秘私密账单，保证双方总额与预算完全一致不穿帮）
    const myTxs = await this.txRepo
      .createQueryBuilder('t')
      .where(
        't.user_id = :uid AND t.is_private = 0 AND t.occurred_at >= :start AND t.occurred_at <= :end',
        { uid: String(userId), start, end },
      )
      .getMany();

    const coupleTxs =
      coupleSpace && partner
        ? await this.txRepo
            .createQueryBuilder('t')
            .where(
              '(t.user_id = :uid OR (t.user_id = :pid AND t.couple_space_id = :sid)) AND t.is_private = 0 AND t.occurred_at >= :start AND t.occurred_at <= :end',
              {
                uid: String(userId),
                pid: String(partner.id),
                sid: String(coupleSpace.id),
                start,
                end,
              },
            )
            .getMany()
        : myTxs;

    const memberIds = partner
      ? [String(userId), String(partner.id)]
      : [String(userId)];
    const categories = await this.catRepo.find({
      where: { userId: In(memberIds) },
    });
    const catMap = new Map(categories.map((c) => [String(c.id), c]));

    const buildSection = (
      budgets: BudgetEntity[],
      txs: TransactionEntity[],
      mergeByName = false,
    ) => {
      let totalSpentCents = 0;
      const catSpentMap = new Map<string, number>();
      const catNameSpentMap = new Map<string, number>();

      for (const tx of txs) {
        const c = toCents(tx.amount);
        const txCat = tx.categoryId ? catMap.get(String(tx.categoryId)) : null;
        if (tx.type === 'EXPENSE') {
          totalSpentCents += c;
          if (tx.categoryId) {
            const key = String(tx.categoryId);
            catSpentMap.set(key, (catSpentMap.get(key) || 0) + c);
            if (txCat?.name) {
              catNameSpentMap.set(
                txCat.name,
                (catNameSpentMap.get(txCat.name) || 0) + c,
              );
            }
          }
        } else if (tx.type === 'REFUND') {
          totalSpentCents -= c;
          if (tx.categoryId) {
            const key = String(tx.categoryId);
            catSpentMap.set(key, (catSpentMap.get(key) || 0) - c);
            if (txCat?.name) {
              catNameSpentMap.set(
                txCat.name,
                (catNameSpentMap.get(txCat.name) || 0) - c,
              );
            }
          }
        }
      }

      const netTotalSpent = fromCents(Math.max(0, totalSpentCents));
      const mainBudget = budgets.find((b) => !b.categoryId) || null;
      const budgetAmount = mainBudget ? mainBudget.amount : 0;
      const remaining = fromCents(toCents(budgetAmount) - toCents(netTotalSpent));
      const usagePercent =
        budgetAmount > 0
          ? Math.round((netTotalSpent / budgetAmount) * 1000) / 10
          : 0;

      const categoryItems = budgets
        .filter((b) => Boolean(b.categoryId))
        .map((b) => {
          const cid = String(b.categoryId);
          const cat = catMap.get(cid);
          // 情侣共同预算下双方各自拥有独立分类 ID，按分类名称合并双人同名分类支出
          const rawCents =
            mergeByName && cat?.name
              ? catNameSpentMap.get(cat.name) || 0
              : catSpentMap.get(cid) || 0;
          const spent = fromCents(Math.max(0, rawCents));
          return {
            id: String(b.id),
            categoryId: cid,
            categoryName: cat?.name || '分类',
            categoryIcon: cat?.icon || '📝',
            amount: b.amount,
            spent,
            remaining: fromCents(toCents(b.amount) - toCents(spent)),
            usagePercent:
              b.amount > 0 ? Math.round((spent / b.amount) * 1000) / 10 : 0,
            isOverBudget: spent > b.amount,
          };
        });

      return {
        budgetId: mainBudget ? String(mainBudget.id) : null,
        totalBudget: budgetAmount,
        totalSpent: netTotalSpent,
        remaining,
        usagePercent,
        isOverBudget: budgetAmount > 0 && netTotalSpent > budgetAmount,
        categoryBudgets: categoryItems,
      };
    };

    return {
      yearMonth: ym,
      personal: buildSection(personalBudgets, myTxs, false),
      couple: coupleSpace ? buildSection(coupleBudgets, coupleTxs, true) : null,
    };
  }

  /**
   * 删除一条预算配置项
   */
  async remove(userId: string, id: string) {
    const { coupleSpace } = await this.coupleContext.getContext(userId);
    const budget = await this.budgetRepo.findOne({ where: { id: String(id) } });
    if (!budget) {
      return { deleted: true };
    }
    const canDelete =
      (budget.scope === 'PERSONAL' &&
        String(budget.userId) === String(userId)) ||
      (budget.scope === 'COUPLE' &&
        coupleSpace &&
        String(budget.coupleSpaceId) === String(coupleSpace.id));
    if (!canDelete) {
      throw new BadRequestException('无权删除该预算配置');
    }
    await this.budgetRepo.remove(budget);
    return { deleted: true };
  }
}

@Controller('budgets')
export class BudgetsController {
  constructor(private readonly budgetsService: BudgetsService) {}

  @Get()
  getOverview(
    @CurrentUser() user: AuthUserPayload,
    @Query('yearMonth') yearMonth?: string,
  ) {
    return this.budgetsService.getMonthlyOverview(user.userId, yearMonth);
  }

  @Post()
  upsert(@CurrentUser() user: AuthUserPayload, @Body() dto: UpsertBudgetDto) {
    return this.budgetsService.upsert(user.userId, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.budgetsService.remove(user.userId, id);
  }
}

@Module({
  imports: [
    CouplesModule,
    TypeOrmModule.forFeature([BudgetEntity, TransactionEntity, CategoryEntity]),
  ],
  controllers: [BudgetsController],
  providers: [BudgetsService],
})
export class BudgetsModule {}
