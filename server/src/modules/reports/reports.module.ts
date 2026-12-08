import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { fromCents, toCents } from '../../common/utils/transformers';
import { CoupleContextService } from '../couples/couple-context.service';
import { CouplesModule } from '../couples/couples.module';
import { ViewScope } from '../transactions/dto/transaction.dto';
import { TransactionsModule } from '../transactions/transactions.module';
import { TransactionsService } from '../transactions/transactions.service';

export type ReportPeriod = 'week' | 'month' | 'year';

/**
 * 多维统计报表服务：输出周/月/年收支趋势、分类占比排行榜、双人消费对比汇总及大额账单 Top 10
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly transactionsService: TransactionsService,
    private readonly coupleContext: CoupleContextService,
  ) {}

  /**
   * 根据统计维度（周/月/年）和锚定日期计算起止日期与趋势分桶标签
   */
  private buildPeriodBuckets(period: ReportPeriod, anchor?: string) {
    const now = new Date();

    if (period === 'year') {
      const year =
        anchor && /^\d{4}/.test(anchor)
          ? Number(anchor.slice(0, 4))
          : now.getFullYear();
      const startDate = `${year}-01-01`;
      const endDate = `${year}-12-31`;
      const buckets = Array.from({ length: 12 }, (_, idx) => {
        const m = String(idx + 1).padStart(2, '0');
        return { key: `${year}-${m}`, label: `${idx + 1}月` };
      });
      return {
        startDate,
        endDate,
        buckets,
        keyExtractor: (dt: Date) =>
          `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`,
      };
    }

    if (period === 'week') {
      const base =
        anchor && /^\d{4}-\d{2}-\d{2}$/.test(anchor)
          ? new Date(`${anchor}T00:00:00`)
          : new Date(now.getFullYear(), now.getMonth(), now.getDate());
      // 计算自然周（周一至周日）
      const day = base.getDay() || 7;
      const monday = new Date(base);
      monday.setDate(base.getDate() - day + 1);

      const weekLabels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
      const buckets: Array<{ key: string; label: string }> = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        buckets.push({ key, label: weekLabels[i] });
      }
      return {
        startDate: buckets[0].key,
        endDate: buckets[6].key,
        buckets,
        keyExtractor: (dt: Date) =>
          `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`,
      };
    }

    // 默认按月统计
    const ym =
      anchor && /^\d{4}-\d{2}/.test(anchor)
        ? anchor.slice(0, 7)
        : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const [y, m] = ym.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const startDate = `${ym}-01`;
    const endDate = `${ym}-${String(daysInMonth).padStart(2, '0')}`;
    const buckets = Array.from({ length: daysInMonth }, (_, idx) => {
      const dayStr = String(idx + 1).padStart(2, '0');
      return { key: `${ym}-${dayStr}`, label: `${idx + 1}日` };
    });

    return {
      startDate,
      endDate,
      buckets,
      keyExtractor: (dt: Date) =>
        `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`,
    };
  }

  /**
   * 聚合生成完整的统计图表分析载荷
   */
  async getAnalytics(
    userId: string,
    period: ReportPeriod = 'month',
    anchor?: string,
    viewScope: ViewScope = 'all',
  ) {
    const { user, coupleSpace, partner } =
      await this.coupleContext.getContext(userId);
    const { startDate, endDate, buckets, keyExtractor } =
      this.buildPeriodBuckets(period, anchor);

    const { summary, items } = await this.transactionsService.list(userId, {
      viewScope,
      startDate,
      endDate,
    });

    // 1. 趋势序列（支出含退款冲抵、收入）
    const trendMap = new Map<
      string,
      { expenseCents: number; incomeCents: number }
    >();
    for (const b of buckets) {
      trendMap.set(b.key, { expenseCents: 0, incomeCents: 0 });
    }

    // 2. 分类构成聚合（按分类名称合并双人同名分类，使合并视角环形图更直观）
    const expenseCatMap = new Map<
      string,
      { name: string; icon: string; color: string; cents: number; count: number }
    >();
    const incomeCatMap = new Map<
      string,
      { name: string; icon: string; color: string; cents: number; count: number }
    >();

    for (const item of items) {
      const dt = new Date(item.occurredAt);
      const bKey = keyExtractor(dt);
      const bucketStat = trendMap.get(bKey);
      const c = toCents(item.amount);

      if (item.type === 'EXPENSE') {
        if (bucketStat) bucketStat.expenseCents += c;
        const catName = item.category?.name || '其他支出';
        const prev = expenseCatMap.get(catName) || {
          name: catName,
          icon: item.category?.icon || '📝',
          color: item.category?.color || '#FF7A59',
          cents: 0,
          count: 0,
        };
        prev.cents += c;
        prev.count += 1;
        expenseCatMap.set(catName, prev);
      } else if (item.type === 'REFUND') {
        if (bucketStat) bucketStat.expenseCents -= c;
        const catName = item.category?.name || '其他支出';
        const prev = expenseCatMap.get(catName);
        if (prev) {
          prev.cents -= c;
        }
      } else if (item.type === 'INCOME') {
        if (bucketStat) bucketStat.incomeCents += c;
        const catName = item.category?.name || '其他收入';
        const prev = incomeCatMap.get(catName) || {
          name: catName,
          icon: item.category?.icon || '💰',
          color: item.category?.color || '#10B981',
          cents: 0,
          count: 0,
        };
        prev.cents += c;
        prev.count += 1;
        incomeCatMap.set(catName, prev);
      }
    }

    const trend = buckets.map((b) => {
      const st = trendMap.get(b.key)!;
      return {
        key: b.key,
        label: b.label,
        expense: fromCents(Math.max(0, st.expenseCents)),
        income: fromCents(st.incomeCents),
      };
    });

    const formatBreakdown = (
      map: Map<
        string,
        { name: string; icon: string; color: string; cents: number; count: number }
      >,
    ) => {
      const valid = Array.from(map.values()).filter((v) => v.cents > 0);
      const totalCents = valid.reduce((acc, v) => acc + v.cents, 0);
      return valid
        .sort((a, b) => b.cents - a.cents)
        .map((v) => ({
          name: v.name,
          icon: v.icon,
          color: v.color,
          amount: fromCents(v.cents),
          count: v.count,
          percent:
            totalCents > 0
              ? Math.round((v.cents / totalCents) * 1000) / 10
              : 0,
        }));
    };

    // 3. 双人消费对比（固定基于双人全量可见账单核算各自支出与共同花销占比）
    const allScopeData =
      viewScope === 'all'
        ? items
        : (
            await this.transactionsService.list(userId, {
              viewScope: 'all',
              startDate,
              endDate,
            })
          ).items;

    let myExpenseCents = 0;
    let partnerExpenseCents = 0;
    let sharedTotalCents = 0;

    for (const tx of allScopeData) {
      const sign =
        tx.type === 'EXPENSE' ? 1 : tx.type === 'REFUND' ? -1 : 0;
      if (sign === 0) continue;
      const delta = toCents(tx.amount) * sign;

      if (String(tx.userId) === String(user.id)) {
        myExpenseCents += delta;
      } else if (partner && String(tx.userId) === String(partner.id)) {
        partnerExpenseCents += delta;
      }
      if (tx.ownership === 'SHARED') {
        sharedTotalCents += delta;
      }
    }

    myExpenseCents = Math.max(0, myExpenseCents);
    partnerExpenseCents = Math.max(0, partnerExpenseCents);
    sharedTotalCents = Math.max(0, sharedTotalCents);
    const combinedCents = myExpenseCents + partnerExpenseCents;

    const topExpenses = items
      .filter((t) => t.type === 'EXPENSE')
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);

    return {
      period,
      startDate,
      endDate,
      viewScope,
      summary,
      trend,
      expenseBreakdown: formatBreakdown(expenseCatMap),
      incomeBreakdown: formatBreakdown(incomeCatMap),
      coupleComparison: {
        isBound: Boolean(coupleSpace && partner),
        myNickname: user.nickname,
        partnerNickname: partner?.nickname || '待绑定伴侣',
        myExpense: fromCents(myExpenseCents),
        partnerExpense: fromCents(partnerExpenseCents),
        sharedExpense: fromCents(sharedTotalCents),
        myPercent:
          combinedCents > 0
            ? Math.round((myExpenseCents / combinedCents) * 1000) / 10
            : 0,
        partnerPercent:
          combinedCents > 0
            ? Math.round((partnerExpenseCents / combinedCents) * 1000) / 10
            : 0,
      },
      topExpenses,
    };
  }
}

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('analytics')
  getAnalytics(
    @CurrentUser() user: AuthUserPayload,
    @Query('period') period?: ReportPeriod,
    @Query('anchor') anchor?: string,
    @Query('viewScope') viewScope?: ViewScope,
  ) {
    return this.reportsService.getAnalytics(
      user.userId,
      period || 'month',
      anchor,
      viewScope || 'all',
    );
  }
}

@Module({
  imports: [CouplesModule, TransactionsModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
