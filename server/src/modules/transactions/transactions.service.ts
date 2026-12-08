import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Not, Repository } from 'typeorm';
import { fromCents, toCents } from '../../common/utils/transformers';
import {
  AccountEntity,
  CategoryEntity,
  TransactionCommentEntity,
  TransactionEntity,
  TransactionReactionEntity,
  UserEntity,
} from '../../entities';
import { CoupleContextService } from '../couples/couple-context.service';
import {
  CreateTransactionDto,
  QueryTransactionsDto,
  UpdateTransactionDto,
  ViewScope,
} from './dto/transaction.dto';

/**
 * 账单核心业务服务：负责收支/转账/退款与账户余额原子联动、三视角查询及私密账单严格隔离
 */
@Injectable()
export class TransactionsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly coupleContext: CoupleContextService,
    @InjectRepository(TransactionEntity)
    private readonly txRepo: Repository<TransactionEntity>,
    @InjectRepository(CategoryEntity)
    private readonly catRepo: Repository<CategoryEntity>,
    @InjectRepository(AccountEntity)
    private readonly accRepo: Repository<AccountEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(TransactionReactionEntity)
    private readonly reactionRepo: Repository<TransactionReactionEntity>,
    @InjectRepository(TransactionCommentEntity)
    private readonly commentRepo: Repository<TransactionCommentEntity>,
  ) {}

  /**
   * 在事务中按方向系数（+1 应用新流水 / -1 回滚旧流水）更新资金账户余额及关联原支出单的已退金额
   */
  async applyBalanceAndRefundEffect(
    manager: EntityManager,
    tx: Pick<
      TransactionEntity,
      | 'userId'
      | 'type'
      | 'amount'
      | 'accountId'
      | 'targetAccountId'
      | 'relatedTransactionId'
    >,
    sign: 1 | -1,
  ): Promise<void> {
    const amountCents = toCents(tx.amount);
    const primaryAccount = await manager.findOne(AccountEntity, {
      where: { id: String(tx.accountId), userId: String(tx.userId) },
      lock: { mode: 'pessimistic_write' },
    });
    if (!primaryAccount) {
      throw new BadRequestException('所选资金账户不存在或不属于当前用户');
    }

    if (tx.type === 'EXPENSE') {
      primaryAccount.balance = fromCents(
        toCents(primaryAccount.balance) - amountCents * sign,
      );
      await manager.save(AccountEntity, primaryAccount);
      return;
    }

    if (tx.type === 'INCOME') {
      primaryAccount.balance = fromCents(
        toCents(primaryAccount.balance) + amountCents * sign,
      );
      await manager.save(AccountEntity, primaryAccount);
      return;
    }

    if (tx.type === 'TRANSFER') {
      if (!tx.targetAccountId) {
        throw new BadRequestException('转账记录必须选择转入目标账户');
      }
      if (String(tx.targetAccountId) === String(tx.accountId)) {
        throw new BadRequestException('转出账户与转入账户不能相同');
      }
      const targetAccount = await manager.findOne(AccountEntity, {
        where: { id: String(tx.targetAccountId), userId: String(tx.userId) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!targetAccount) {
        throw new BadRequestException('转入目标账户不存在或不属于当前用户');
      }
      primaryAccount.balance = fromCents(
        toCents(primaryAccount.balance) - amountCents * sign,
      );
      targetAccount.balance = fromCents(
        toCents(targetAccount.balance) + amountCents * sign,
      );
      await manager.save(AccountEntity, [primaryAccount, targetAccount]);
      return;
    }

    if (tx.type === 'REFUND') {
      primaryAccount.balance = fromCents(
        toCents(primaryAccount.balance) + amountCents * sign,
      );
      await manager.save(AccountEntity, primaryAccount);

      if (tx.relatedTransactionId) {
        const originTx = await manager.findOne(TransactionEntity, {
          where: {
            id: String(tx.relatedTransactionId),
            userId: String(tx.userId),
          },
          lock: { mode: 'pessimistic_write' },
        });
        if (!originTx || originTx.type !== 'EXPENSE') {
          throw new BadRequestException('关联退款的原支出账单无效');
        }
        const nextRefundedCents =
          toCents(originTx.refundedAmount) + amountCents * sign;
        if (sign === 1 && nextRefundedCents > toCents(originTx.amount)) {
          throw new BadRequestException('累计退款金额不能超过原支出账单总额');
        }
        originTx.refundedAmount = fromCents(Math.max(0, nextRefundedCents));
        await manager.save(TransactionEntity, originTx);
      }
    }
  }

  /**
   * 校验并计算共同消费 AA 分摊字段；若开启惊喜私密则强制关闭 AA 以防在平账面板剧透
   */
  private normalizeSharedAndAa(params: {
    type: TransactionEntity['type'];
    amount: number;
    ownership?: TransactionEntity['ownership'];
    needAa?: boolean;
    payerShareAmount?: number | null;
    isPrivate?: boolean;
    hasCoupleSpace: boolean;
  }) {
    const isPrivate = Boolean(params.isPrivate);
    const ownership = params.ownership || 'PERSONAL';

    if (ownership === 'SHARED' && !params.hasCoupleSpace && params.needAa) {
      throw new BadRequestException('请先绑定伴侣后再开启共同消费 AA 分摊');
    }

    // 私密礼物账单不能进入 AA 欠款池，否则对方会在 AA 结算中心看到金额剧透
    const needAa =
      !isPrivate &&
      params.type === 'EXPENSE' &&
      ownership === 'SHARED' &&
      params.hasCoupleSpace &&
      Boolean(params.needAa);

    let payerShareAmount: number | null = null;
    if (needAa) {
      const totalCents = toCents(params.amount);
      if (
        params.payerShareAmount !== undefined &&
        params.payerShareAmount !== null
      ) {
        const shareCents = toCents(params.payerShareAmount);
        if (shareCents < 0 || shareCents > totalCents) {
          throw new BadRequestException('个人承担金额必须在 0 到账单总金额之间');
        }
        payerShareAmount = fromCents(shareCents);
      } else {
        // 默认按 50% : 50% 均摊计算
        payerShareAmount = fromCents(Math.round(totalCents / 2));
      }
    }

    return {
      ownership,
      isPrivate,
      needAa,
      payerShareAmount,
    };
  }

  /**
   * 创建新账单流水并同步更新资金账户余额
   */
  async create(userId: string, dto: CreateTransactionDto) {
    const { coupleSpace } = await this.coupleContext.getContext(userId);

    if (dto.type !== 'TRANSFER' && !dto.categoryId) {
      // 若为关联退款且未显式传分类，则自动继承原支出账单的分类以准确冲抵分类统计
      if (dto.type === 'REFUND' && dto.relatedTransactionId) {
        const origin = await this.txRepo.findOne({
          where: { id: String(dto.relatedTransactionId), userId: String(userId) },
        });
        if (!origin) {
          throw new NotFoundException('关联退款的原账单不存在');
        }
        dto.categoryId = origin.categoryId;
      } else {
        throw new BadRequestException('请选择收支分类');
      }
    }

    const normalized = this.normalizeSharedAndAa({
      type: dto.type,
      amount: dto.amount,
      ownership: dto.ownership,
      needAa: dto.needAa,
      payerShareAmount: dto.payerShareAmount,
      isPrivate: dto.isPrivate,
      hasCoupleSpace: Boolean(coupleSpace),
    });

    const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();
    if (Number.isNaN(occurredAt.getTime())) {
      throw new BadRequestException('记账时间格式无效');
    }

    const savedId = await this.dataSource.transaction(async (manager) => {
      const entity = manager.create(TransactionEntity, {
        userId: String(userId),
        coupleSpaceId: coupleSpace ? String(coupleSpace.id) : null,
        type: dto.type,
        amount: dto.amount,
        categoryId: dto.type === 'TRANSFER' ? null : (dto.categoryId ?? null),
        accountId: String(dto.accountId),
        targetAccountId:
          dto.type === 'TRANSFER' && dto.targetAccountId
            ? String(dto.targetAccountId)
            : null,
        relatedTransactionId:
          dto.type === 'REFUND' && dto.relatedTransactionId
            ? String(dto.relatedTransactionId)
            : null,
        refundedAmount: 0,
        ownership: normalized.ownership,
        needAa: normalized.needAa,
        payerShareAmount: normalized.payerShareAmount,
        settlementId: null,
        isPrivate: normalized.isPrivate,
        occurredAt,
        note: dto.note?.trim() ?? '',
        tags: Array.isArray(dto.tags) ? dto.tags.slice(0, 8) : [],
        images: Array.isArray(dto.images) ? dto.images.slice(0, 3) : [],
        externalSource: null,
        externalTradeNo: null,
      });

      await this.applyBalanceAndRefundEffect(manager, entity, 1);
      const saved = await manager.save(TransactionEntity, entity);
      return String(saved.id);
    });

    return this.getDetail(userId, savedId);
  }

  /**
   * 编辑本人账单：自动先回滚旧账单余额效应，再应用修改后的新账单余额效应
   */
  async update(userId: string, txId: string, dto: UpdateTransactionDto) {
    const { coupleSpace } = await this.coupleContext.getContext(userId);

    await this.dataSource.transaction(async (manager) => {
      const existing = await manager.findOne(TransactionEntity, {
        where: { id: String(txId) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!existing) {
        throw new NotFoundException('未找到该笔账单');
      }
      if (String(existing.userId) !== String(userId)) {
        throw new ForbiddenException('仅账单记录人本人可修改该账单');
      }
      if (existing.settlementId) {
        throw new BadRequestException('该笔共同账单已完成 AA 平账结算，不可修改金额或账户');
      }

      // 1. 回滚原账单对账户余额及关联退款的影响
      await this.applyBalanceAndRefundEffect(manager, existing, -1);

      // 2. 合并新字段
      const nextType = dto.type ?? existing.type;
      const nextAmount = dto.amount ?? existing.amount;
      const nextAccountId = dto.accountId
        ? String(dto.accountId)
        : String(existing.accountId);
      const nextTargetAccountId =
        nextType === 'TRANSFER'
          ? String(dto.targetAccountId ?? existing.targetAccountId ?? '')
          : null;

      const normalized = this.normalizeSharedAndAa({
        type: nextType,
        amount: nextAmount,
        ownership: dto.ownership ?? existing.ownership,
        needAa: dto.needAa ?? existing.needAa,
        payerShareAmount:
          dto.payerShareAmount !== undefined
            ? dto.payerShareAmount
            : existing.payerShareAmount,
        isPrivate: dto.isPrivate ?? existing.isPrivate,
        hasCoupleSpace: Boolean(coupleSpace),
      });

      existing.type = nextType;
      existing.amount = nextAmount;
      existing.accountId = nextAccountId;
      existing.targetAccountId = nextTargetAccountId || null;
      existing.categoryId =
        nextType === 'TRANSFER'
          ? null
          : dto.categoryId !== undefined
            ? dto.categoryId
            : existing.categoryId;
      existing.ownership = normalized.ownership;
      existing.needAa = normalized.needAa;
      existing.payerShareAmount = normalized.payerShareAmount;
      existing.isPrivate = normalized.isPrivate;

      if (dto.occurredAt !== undefined) {
        const dt = new Date(dto.occurredAt);
        if (Number.isNaN(dt.getTime())) {
          throw new BadRequestException('记账时间格式无效');
        }
        existing.occurredAt = dt;
      }
      if (dto.note !== undefined) {
        existing.note = dto.note.trim();
      }
      if (dto.tags !== undefined) {
        existing.tags = dto.tags.slice(0, 8);
      }
      if (dto.images !== undefined) {
        existing.images = dto.images.slice(0, 3);
      }

      // 3. 重新应用新账单对账户余额的影响
      await this.applyBalanceAndRefundEffect(manager, existing, 1);
      await manager.save(TransactionEntity, existing);
    });

    return this.getDetail(userId, txId);
  }

  /**
   * 删除本人账单并在事务中回滚对应资金账户余额变动
   */
  async remove(userId: string, txId: string) {
    return this.dataSource.transaction(async (manager) => {
      const existing = await manager.findOne(TransactionEntity, {
        where: { id: String(txId) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!existing) {
        throw new NotFoundException('未找到该笔账单');
      }
      if (String(existing.userId) !== String(userId)) {
        throw new ForbiddenException('仅账单记录人本人可删除该账单');
      }
      if (existing.settlementId) {
        throw new BadRequestException('该笔共同账单已完成 AA 平账结算，不可删除');
      }

      await this.applyBalanceAndRefundEffect(manager, existing, -1);
      await manager.delete(TransactionReactionEntity, {
        transactionId: String(txId),
      });
      await manager.delete(TransactionCommentEntity, {
        transactionId: String(txId),
      });
      await manager.remove(TransactionEntity, existing);
      return { deleted: true, id: String(txId) };
    });
  }

  /**
   * 一键切换「惊喜私密账单」公开状态（礼物送出后即可向伴侣公开展示）
   */
  async togglePrivacy(userId: string, txId: string) {
    const tx = await this.txRepo.findOne({ where: { id: String(txId) } });
    if (!tx) {
      throw new NotFoundException('未找到该笔账单');
    }
    if (String(tx.userId) !== String(userId)) {
      throw new ForbiddenException('仅账单创建人可修改私密可见状态');
    }
    tx.isPrivate = !tx.isPrivate;
    if (tx.isPrivate) {
      tx.needAa = false;
      tx.payerShareAmount = null;
    }
    await this.txRepo.save(tx);
    return this.getDetail(userId, txId);
  }

  /**
   * 解析时间范围筛选条件（支持按 YYYY-MM 月份或显式 startDate/endDate 过滤）
   */
  private resolveDateRange(query: {
    yearMonth?: string;
    startDate?: string;
    endDate?: string;
  }): { start?: Date; end?: Date } {
    if (query.startDate || query.endDate) {
      const start = query.startDate
        ? new Date(`${query.startDate}T00:00:00`)
        : undefined;
      const end = query.endDate
        ? new Date(`${query.endDate}T23:59:59.999`)
        : undefined;
      return { start, end };
    }
    if (query.yearMonth && /^\d{4}-\d{2}$/.test(query.yearMonth)) {
      const [y, m] = query.yearMonth.split('-').map(Number);
      const start = new Date(y, m - 1, 1, 0, 0, 0, 0);
      const end = new Date(y, m, 0, 23, 59, 59, 999);
      return { start, end };
    }
    return {};
  }

  /**
   * 批量富化账单关联的记录人、分类、账户及点赞评论摘要信息，全部 ID 保持字符串输出
   */
  async enrichTransactions(list: TransactionEntity[], currentUserId: string) {
    if (list.length === 0) {
      return [];
    }

    const userIds = Array.from(new Set(list.map((t) => String(t.userId))));
    const catIds = Array.from(
      new Set(list.map((t) => t.categoryId).filter(Boolean) as string[]),
    );
    const accIds = Array.from(
      new Set(
        list
          .flatMap((t) => [t.accountId, t.targetAccountId])
          .filter(Boolean) as string[],
      ),
    );
    const txIds = list.map((t) => String(t.id));

    const [users, cats, accs, reactions, comments] = await Promise.all([
      userIds.length
        ? this.userRepo.find({ where: { id: In(userIds) } })
        : Promise.resolve([]),
      catIds.length
        ? this.catRepo.find({ where: { id: In(catIds) } })
        : Promise.resolve([]),
      accIds.length
        ? this.accRepo.find({ where: { id: In(accIds) } })
        : Promise.resolve([]),
      this.reactionRepo.find({ where: { transactionId: In(txIds) } }),
      this.commentRepo.find({ where: { transactionId: In(txIds) } }),
    ]);

    const userMap = new Map(users.map((u) => [String(u.id), u]));
    const catMap = new Map(cats.map((c) => [String(c.id), c]));
    const accMap = new Map(accs.map((a) => [String(a.id), a]));

    const reactionGroup = new Map<string, TransactionReactionEntity[]>();
    for (const r of reactions) {
      const key = String(r.transactionId);
      const arr = reactionGroup.get(key) || [];
      arr.push(r);
      reactionGroup.set(key, arr);
    }

    const commentCountMap = new Map<string, number>();
    for (const c of comments) {
      const key = String(c.transactionId);
      commentCountMap.set(key, (commentCountMap.get(key) || 0) + 1);
    }

    return list.map((tx) => {
      const uid = String(tx.userId);
      const u = userMap.get(uid);
      const cat = tx.categoryId ? catMap.get(String(tx.categoryId)) : null;
      const acc = accMap.get(String(tx.accountId));
      const targetAcc = tx.targetAccountId
        ? accMap.get(String(tx.targetAccountId))
        : null;
      const txReactions = reactionGroup.get(String(tx.id)) || [];

      return {
        id: String(tx.id),
        userId: uid,
        coupleSpaceId: tx.coupleSpaceId ? String(tx.coupleSpaceId) : null,
        isMine: uid === String(currentUserId),
        recorder: u
          ? {
              id: String(u.id),
              nickname: u.nickname,
              avatarUrl: u.avatarUrl,
            }
          : { id: uid, nickname: '未知用户', avatarUrl: null },
        type: tx.type,
        amount: tx.amount,
        refundedAmount: tx.refundedAmount ?? 0,
        categoryId: tx.categoryId ? String(tx.categoryId) : null,
        category: cat
          ? {
              id: String(cat.id),
              name: cat.name,
              icon: cat.icon,
              color: cat.color,
            }
          : null,
        accountId: String(tx.accountId),
        account: acc
          ? {
              id: String(acc.id),
              name: acc.name,
              icon: acc.icon,
            }
          : null,
        targetAccountId: tx.targetAccountId ? String(tx.targetAccountId) : null,
        targetAccount: targetAcc
          ? {
              id: String(targetAcc.id),
              name: targetAcc.name,
              icon: targetAcc.icon,
            }
          : null,
        relatedTransactionId: tx.relatedTransactionId
          ? String(tx.relatedTransactionId)
          : null,
        ownership: tx.ownership,
        needAa: tx.needAa,
        payerShareAmount: tx.payerShareAmount,
        settlementId: tx.settlementId ? String(tx.settlementId) : null,
        isPrivate: tx.isPrivate,
        occurredAt: tx.occurredAt,
        note: tx.note,
        tags: tx.tags || [],
        images: tx.images || [],
        reactions: txReactions.map((r) => ({
          id: String(r.id),
          userId: String(r.userId),
          emoji: r.emoji,
        })),
        commentCount: commentCountMap.get(String(tx.id)) || 0,
        createdAt: tx.createdAt,
      };
    });
  }

  /**
   * 按三视角（我的 / TA的 / 双人合并）及多维检索条件查询账单列表与汇总指标
   */
  async list(userId: string, query: QueryTransactionsDto) {
    const { coupleSpace, partner } = await this.coupleContext.getContext(userId);
    const scope: ViewScope = query.viewScope || 'all';

    if (scope === 'partner' && (!coupleSpace || !partner)) {
      return {
        summary: {
          totalExpense: 0,
          totalIncome: 0,
          netBalance: 0,
          sharedExpense: 0,
          count: 0,
        },
        items: [],
      };
    }

    const qb = this.txRepo.createQueryBuilder('t');

    // SQL 层强制执行三视角与惊喜私密账单隔离，绝不向伴侣暴露 is_private = 1 的记录
    if (scope === 'mine' || !coupleSpace || !partner) {
      qb.where('t.user_id = :myId', { myId: String(userId) });
    } else if (scope === 'partner') {
      qb.where(
        't.user_id = :partnerId AND t.couple_space_id = :spaceId AND t.is_private = 0',
        {
          partnerId: String(partner.id),
          spaceId: String(coupleSpace.id),
        },
      );
    } else {
      qb.where(
        '(t.user_id = :myId OR (t.user_id = :partnerId AND t.couple_space_id = :spaceId AND t.is_private = 0))',
        {
          myId: String(userId),
          partnerId: String(partner.id),
          spaceId: String(coupleSpace.id),
        },
      );
    }

    const { start, end } = this.resolveDateRange(query);
    if (start) {
      qb.andWhere('t.occurred_at >= :start', { start });
    }
    if (end) {
      qb.andWhere('t.occurred_at <= :end', { end });
    }
    if (query.type) {
      qb.andWhere('t.type = :type', { type: query.type });
    }
    if (query.categoryId) {
      qb.andWhere('t.category_id = :categoryId', {
        categoryId: String(query.categoryId),
      });
    }
    if (query.accountId) {
      qb.andWhere(
        '(t.account_id = :accountId OR t.target_account_id = :accountId)',
        { accountId: String(query.accountId) },
      );
    }
    if (query.ownership) {
      qb.andWhere('t.ownership = :ownership', { ownership: query.ownership });
    }
    if (query.minAmount !== undefined) {
      qb.andWhere('t.amount >= :minAmount', { minAmount: query.minAmount });
    }
    if (query.maxAmount !== undefined) {
      qb.andWhere('t.amount <= :maxAmount', { maxAmount: query.maxAmount });
    }
    if (query.keyword && query.keyword.trim()) {
      const kw = `%${query.keyword.trim()}%`;
      qb.leftJoin(CategoryEntity, 'cat', 'cat.id = t.category_id');
      qb.andWhere('(t.note LIKE :kw OR cat.name LIKE :kw)', { kw });
    }

    qb.orderBy('t.occurred_at', 'DESC').addOrderBy('t.id', 'DESC');

    const rawList = await qb.getMany();
    const enriched = await this.enrichTransactions(rawList, userId);

    // 核算当前筛选结果的总支出（含退款冲抵）、总收入与共同消费净支出
    let expenseCents = 0;
    let incomeCents = 0;
    let sharedExpenseCents = 0;

    for (const tx of rawList) {
      const c = toCents(tx.amount);
      if (tx.type === 'EXPENSE') {
        expenseCents += c;
        if (tx.ownership === 'SHARED') {
          sharedExpenseCents += c;
        }
      } else if (tx.type === 'REFUND') {
        expenseCents -= c;
        if (tx.ownership === 'SHARED') {
          sharedExpenseCents -= c;
        }
      } else if (tx.type === 'INCOME') {
        incomeCents += c;
      }
    }

    const finalExpenseCents = Math.max(0, expenseCents);
    const finalSharedCents = Math.max(0, sharedExpenseCents);

    return {
      summary: {
        totalExpense: fromCents(finalExpenseCents),
        totalIncome: fromCents(incomeCents),
        netBalance: fromCents(incomeCents - finalExpenseCents),
        sharedExpense: fromCents(finalSharedCents),
        count: enriched.length,
      },
      items: enriched,
    };
  }

  /**
   * 生成日历视图按日收支聚合数据（支持三视角切换）
   */
  async getMonthlyCalendar(
    userId: string,
    yearMonth: string,
    viewScope: ViewScope = 'all',
  ) {
    const targetMonth =
      yearMonth && /^\d{4}-\d{2}$/.test(yearMonth)
        ? yearMonth
        : new Date().toISOString().slice(0, 7);

    const { items } = await this.list(userId, {
      yearMonth: targetMonth,
      viewScope,
    });

    const dailyMap = new Map<
      string,
      { expenseCents: number; incomeCents: number; count: number }
    >();

    for (const item of items) {
      const dt = new Date(item.occurredAt);
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      const dayKey = `${y}-${m}-${d}`;

      const entry = dailyMap.get(dayKey) || {
        expenseCents: 0,
        incomeCents: 0,
        count: 0,
      };
      const c = toCents(item.amount);
      if (item.type === 'EXPENSE') {
        entry.expenseCents += c;
      } else if (item.type === 'REFUND') {
        entry.expenseCents -= c;
      } else if (item.type === 'INCOME') {
        entry.incomeCents += c;
      }
      entry.count += 1;
      dailyMap.set(dayKey, entry);
    }

    const days = Array.from(dailyMap.entries())
      .map(([date, stat]) => ({
        date,
        expense: fromCents(Math.max(0, stat.expenseCents)),
        income: fromCents(stat.incomeCents),
        count: stat.count,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      yearMonth: targetMonth,
      days,
    };
  }

  /**
   * 获取单笔账单完整详情（含所有互动表情与完整评论留言），严格校验情侣可见性与私密保护
   */
  async getDetail(userId: string, txId: string) {
    const tx = await this.txRepo.findOne({ where: { id: String(txId) } });
    if (!tx) {
      throw new NotFoundException('未找到该笔账单');
    }

    const { coupleSpace, partner } = await this.coupleContext.getContext(userId);
    const isOwner = String(tx.userId) === String(userId);

    if (!isOwner) {
      const canPartnerView =
        coupleSpace &&
        partner &&
        String(tx.userId) === String(partner.id) &&
        String(tx.coupleSpaceId) === String(coupleSpace.id) &&
        !tx.isPrivate;

      if (!canPartnerView) {
        throw new ForbiddenException('无权查看该笔账单');
      }
    } else {
      // 记录人本人打开账单详情时，自动消掉该笔账单下他人产生的未读互动红点
      await Promise.all([
        this.reactionRepo.update(
          {
            transactionId: String(tx.id),
            userId: Not(String(userId)),
            isRead: false,
          },
          { isRead: true },
        ),
        this.commentRepo.update(
          {
            transactionId: String(tx.id),
            userId: Not(String(userId)),
            isRead: false,
          },
          { isRead: true },
        ),
      ]);
    }

    const [enriched] = await this.enrichTransactions([tx], userId);
    const comments = await this.commentRepo.find({
      where: { transactionId: String(tx.id) },
      order: { createdAt: 'ASC', id: 'ASC' },
    });

    const commentUserIds = Array.from(
      new Set(comments.map((c) => String(c.userId))),
    );
    const commentUsers = commentUserIds.length
      ? await this.userRepo.find({ where: { id: In(commentUserIds) } })
      : [];
    const cuMap = new Map(commentUsers.map((u) => [String(u.id), u]));

    return {
      ...enriched,
      comments: comments.map((c) => {
        const author = cuMap.get(String(c.userId));
        return {
          id: String(c.id),
          userId: String(c.userId),
          nickname: author?.nickname || '用户',
          avatarUrl: author?.avatarUrl || null,
          isMine: String(c.userId) === String(userId),
          content: c.content,
          createdAt: c.createdAt,
        };
      }),
    };
  }
}
