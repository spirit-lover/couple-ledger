import { ForbiddenException } from '@nestjs/common';
import * as iconv from 'iconv-lite';
import {
  decimalTransformer,
  fromCents,
  toCents,
} from './common/utils/transformers';
import { ImportExportService } from './modules/import-export/import-export.module';
import { RecurringService } from './modules/recurring/recurring.module';
import { SettlementsService } from './modules/settlements/settlements.module';
import { TransactionsService } from './modules/transactions/transactions.service';

describe('Couple Ledger Backend Core Engine', () => {
  describe('1. 金额精度与转换器校验', () => {
    it('应当精确处理 0.1 + 0.2 浮点累加并保留合法 0', () => {
      const sum = fromCents(toCents(0.1) + toCents(0.2));
      expect(sum).toBe(0.3);
      expect(decimalTransformer.from('0.00')).toBe(0);
      expect(decimalTransformer.from(null)).toBeNull();
      expect(decimalTransformer.to(0)).toBe('0.00');
    });
  });

  describe('2. 资金账户余额与退款原子联动', () => {
    const createMockManager = (initialStore: Record<string, any>) => {
      return {
        findOne: jest.fn(async (_Entity: any, opts: any) => {
          const id = opts?.where?.id;
          return initialStore[id] || null;
        }),
        save: jest.fn(async (_Entity: any, target: any) => target),
      } as any;
    };

    const service = new TransactionsService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    it('支出、收入、转账与回滚应当严格保持资金账户零漂移', async () => {
      const accA = { id: '101', userId: '1', balance: 500 };
      const accB = { id: '102', userId: '1', balance: 100 };
      const manager = createMockManager({ '101': accA, '102': accB });

      // 1. 支出 88.65 元
      await service.applyBalanceAndRefundEffect(
        manager,
        {
          userId: '1',
          type: 'EXPENSE',
          amount: 88.65,
          accountId: '101',
          targetAccountId: null,
          relatedTransactionId: null,
        },
        1,
      );
      expect(accA.balance).toBe(411.35);

      // 2. 收入 100.05 元
      await service.applyBalanceAndRefundEffect(
        manager,
        {
          userId: '1',
          type: 'INCOME',
          amount: 100.05,
          accountId: '101',
          targetAccountId: null,
          relatedTransactionId: null,
        },
        1,
      );
      expect(accA.balance).toBe(511.4);

      // 3. 从 101 转账 200 元至 102
      await service.applyBalanceAndRefundEffect(
        manager,
        {
          userId: '1',
          type: 'TRANSFER',
          amount: 200,
          accountId: '101',
          targetAccountId: '102',
          relatedTransactionId: null,
        },
        1,
      );
      expect(accA.balance).toBe(311.4);
      expect(accB.balance).toBe(300);

      // 4. 删除转账回滚
      await service.applyBalanceAndRefundEffect(
        manager,
        {
          userId: '1',
          type: 'TRANSFER',
          amount: 200,
          accountId: '101',
          targetAccountId: '102',
          relatedTransactionId: null,
        },
        -1,
      );
      expect(accA.balance).toBe(511.4);
      expect(accB.balance).toBe(100);
    });

    it('关联退款应当退回账户余额并拦截超过原支出的超额退款', async () => {
      const accA = { id: '101', userId: '1', balance: 100 };
      const originExpense = {
        id: '9001',
        userId: '1',
        type: 'EXPENSE',
        amount: 60,
        refundedAmount: 20,
      };
      const manager = createMockManager({ '101': accA, '9001': originExpense });

      await service.applyBalanceAndRefundEffect(
        manager,
        {
          userId: '1',
          type: 'REFUND',
          amount: 30,
          accountId: '101',
          targetAccountId: null,
          relatedTransactionId: '9001',
        },
        1,
      );
      expect(accA.balance).toBe(130);
      expect(originExpense.refundedAmount).toBe(50);

      await expect(
        service.applyBalanceAndRefundEffect(
          manager,
          {
            userId: '1',
            type: 'REFUND',
            amount: 15,
            accountId: '101',
            targetAccountId: null,
            relatedTransactionId: '9001',
          },
          1,
        ),
      ).rejects.toThrow('累计退款金额不能超过原支出账单总额');
    });
  });

  describe('3. 情侣三视角查询 (mine / partner / all) 与惊喜私密账单严格屏蔽', () => {
    const mockBills = [
      {
        id: '1001',
        userId: '1',
        coupleSpaceId: '50',
        type: 'EXPENSE',
        amount: 40,
        refundedAmount: 0,
        categoryId: '10',
        accountId: '101',
        targetAccountId: null,
        relatedTransactionId: null,
        ownership: 'SHARED',
        needAa: true,
        payerShareAmount: 20,
        settlementId: null,
        isPrivate: false,
        occurredAt: new Date('2026-12-05T12:00:00Z'),
        note: '双人午餐',
        tags: [],
        images: [],
        createdAt: new Date(),
      },
      {
        id: '1002',
        userId: '2',
        coupleSpaceId: '50',
        type: 'EXPENSE',
        amount: 68,
        refundedAmount: 0,
        categoryId: '11',
        accountId: '201',
        targetAccountId: null,
        relatedTransactionId: null,
        ownership: 'PERSONAL',
        needAa: false,
        payerShareAmount: null,
        settlementId: null,
        isPrivate: false,
        occurredAt: new Date('2026-12-06T12:00:00Z'),
        note: '对象的公开下午茶',
        tags: [],
        images: [],
        createdAt: new Date(),
      },
      {
        id: '1003',
        userId: '2',
        coupleSpaceId: '50',
        type: 'EXPENSE',
        amount: 520,
        refundedAmount: 0,
        categoryId: '12',
        accountId: '201',
        targetAccountId: null,
        relatedTransactionId: null,
        ownership: 'PERSONAL',
        needAa: false,
        payerShareAmount: null,
        settlementId: null,
        isPrivate: true,
        occurredAt: new Date('2026-12-07T12:00:00Z'),
        note: '给对象准备的纪念日惊喜项链',
        tags: [],
        images: [],
        createdAt: new Date(),
      },
    ];

    const buildTxServiceWithSqlFilter = () => {
      let whereClause = '';
      let whereParams: Record<string, any> = {};

      const mockQb = {
        where: jest.fn((sql: string, params: Record<string, any>) => {
          whereClause = sql;
          whereParams = params || {};
          return mockQb;
        }),
        andWhere: jest.fn(() => mockQb),
        leftJoin: jest.fn(() => mockQb),
        orderBy: jest.fn(() => mockQb),
        addOrderBy: jest.fn(() => mockQb),
        getMany: jest.fn(async () => {
          return mockBills.filter((b) => {
            if (whereClause === 't.user_id = :myId') {
              return b.userId === whereParams.myId;
            }
            if (whereClause.includes('t.user_id = :partnerId') && !whereClause.includes(':myId')) {
              return (
                b.userId === whereParams.partnerId &&
                b.coupleSpaceId === whereParams.spaceId &&
                !b.isPrivate
              );
            }
            return (
              b.userId === whereParams.myId ||
              (b.userId === whereParams.partnerId &&
                b.coupleSpaceId === whereParams.spaceId &&
                !b.isPrivate)
            );
          });
        }),
      };

      const coupleContext = {
        getContext: jest.fn(async (uid: string) => ({
          user: { id: uid, nickname: uid === '1' ? '小明' : '小红' },
          coupleSpace: { id: '50', status: 'ACTIVE' },
          partner:
            uid === '1'
              ? { id: '2', nickname: '小红' }
              : { id: '1', nickname: '小明' },
        })),
      };

      const txRepo = {
        createQueryBuilder: jest.fn(() => mockQb),
        findOne: jest.fn(async ({ where }: any) =>
          mockBills.find((b) => b.id === where.id) || null,
        ),
      };

      const emptyRepo = {
        find: jest.fn(async () => []),
        update: jest.fn(async () => ({})),
      };

      return new TransactionsService(
        {} as any,
        coupleContext as any,
        txRepo as any,
        emptyRepo as any,
        emptyRepo as any,
        emptyRepo as any,
        emptyRepo as any,
        emptyRepo as any,
      );
    };

    it('在 mine / partner / all 三视角下应当准确过滤且绝不向伴侣泄露 isPrivate=true 的惊喜账单与金额', async () => {
      const txService = buildTxServiceWithSqlFilter();

      // 用户 1 查看 mine：仅看到自己的 40 元账单
      const mineRes = await txService.list('1', { viewScope: 'mine' });
      expect(mineRes.items.map((i) => i.id)).toEqual(['1001']);
      expect(mineRes.summary.totalExpense).toBe(40);

      // 用户 1 查看 partner：只能看到伴侣公开的 68 元账单，看不到 520 元惊喜私密账单
      const partnerRes = await txService.list('1', { viewScope: 'partner' });
      expect(partnerRes.items.map((i) => i.id)).toEqual(['1002']);
      expect(partnerRes.summary.totalExpense).toBe(68);

      // 用户 1 查看 all 双人合并：合计 40 + 68 = 108 元，伴侣的 520 元私密账单不剧透
      const allForUser1 = await txService.list('1', { viewScope: 'all' });
      expect(allForUser1.items.map((i) => i.id)).toEqual(['1001', '1002']);
      expect(allForUser1.summary.totalExpense).toBe(108);

      // 用户 2（私密账单记录人本人）查看 all：能完整看到包含自己私密账单在内的全部 3 笔（628 元）
      const allForUser2 = await txService.list('2', { viewScope: 'all' });
      expect(allForUser2.items.map((i) => i.id)).toEqual([
        '1001',
        '1002',
        '1003',
      ]);
      expect(allForUser2.summary.totalExpense).toBe(628);

      // 用户 1 尝试通过账单 ID 直接请求伴侣的私密账单详情时，必须抛出 ForbiddenException
      await expect(txService.getDetail('1', '1003')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('4. 共同消费 AA 垫付净差额计算与一键平账状态流转', () => {
    it('应当支持默认均摊、自定义分摊额及部分退款折算，并在一键平账后清空待结算池', async () => {
      const unsettledStore = [
        // 用户 1 垫付 200 元（发生 50 元退款，净支出 150 元，默认 50:50 -> 用户 2 欠用户 1 共 75 元）
        {
          id: '301',
          userId: '1',
          coupleSpaceId: '50',
          type: 'EXPENSE',
          amount: 200,
          refundedAmount: 50,
          ownership: 'SHARED',
          needAa: true,
          payerShareAmount: 100,
          isPrivate: false,
          settlementId: null,
          note: '火锅团购',
          occurredAt: new Date(),
        },
        // 用户 2 垫付 100 元（自定义用户 2 自己承担 70 元，用户 1 承担 30 元 -> 用户 1 欠用户 2 共 30 元）
        {
          id: '302',
          userId: '2',
          coupleSpaceId: '50',
          type: 'EXPENSE',
          amount: 100,
          refundedAmount: 0,
          ownership: 'SHARED',
          needAa: true,
          payerShareAmount: 70,
          isPrivate: false,
          settlementId: null,
          note: '电影票零食',
          occurredAt: new Date(),
        },
      ];
      const settlementHistory: any[] = [];

      const coupleContext = {
        getContext: jest.fn(async () => ({
          user: { id: '1', nickname: '小明' },
          coupleSpace: { id: '50', status: 'ACTIVE' },
          partner: { id: '2', nickname: '小红' },
        })),
      };

      const txRepo = {
        find: jest.fn(async () =>
          unsettledStore.filter((t) => t.settlementId === null),
        ),
      };
      const settlementRepo = {
        find: jest.fn(async () => settlementHistory),
      };
      const dataSource = {
        transaction: jest.fn(async (cb: any) => {
          const manager = {
            create: (_E: any, payload: any) => ({ id: '8801', ...payload, createdAt: new Date() }),
            save: async (_E: any, entity: any) => {
              settlementHistory.push(entity);
              return entity;
            },
            update: async (_E: any, _criteria: any, partial: any) => {
              for (const bill of unsettledStore) {
                bill.settlementId = partial.settlementId;
              }
            },
          };
          return cb(manager);
        }),
      };

      const settlementsService = new SettlementsService(
        dataSource as any,
        coupleContext as any,
        txRepo as any,
        settlementRepo as any,
      );

      // 平账前核算：用户 2 欠用户 1 (75 - 30) = 45 元
      const before = await settlementsService.getUnsettledSummary('1');
      expect(before.unsettledCount).toBe(2);
      expect(before.myPaidTotal).toBe(150);
      expect(before.partnerPaidTotal).toBe(100);
      expect(before.direction).toBe('PARTNER_OWES_ME');
      expect(before.netAmount).toBe(45);

      // 执行一键平账
      const after = await settlementsService.settleAll('1', {
        note: '月底微信转账结清',
      });
      expect(after.unsettledCount).toBe(0);
      expect(after.netAmount).toBe(0);
      expect(after.direction).toBe('BALANCED');
      expect(after.history).toHaveLength(1);
      expect(after.history[0].netAmount).toBe(45);
      expect(unsettledStore.every((b) => b.settlementId === '8801')).toBe(true);
    });
  });

  describe('5. 周期自动记账日期推算', () => {
    const recurringService = new RecurringService({} as any, {} as any);

    it('按月周期遇到 2 月短月应当安全收敛至月末最后一天', () => {
      const next = recurringService.computeNextDate('2026-01-31', 'MONTHLY', 31);
      expect(next).toBe('2026-02-28');
    });
  });

  describe('6. 微信与支付宝 CSV 账单解析及 externalTradeNo 幂等防重', () => {
    it('应当正确跳过前导说明行并解析 GB18030 编码的支付宝账单', () => {
      const importService = new ImportExportService(
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
      );
      const rawAlipayCsv = [
        '支付宝交易记录明细查询',
        '账号:[test@example.com]',
        '------------------------交易记录明细列表------------------------',
        '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号',
        '2026-12-01 12:30:00,餐饮美食,霸王茶姬,***,伯牙绝弦大杯,支出,22.50,花呗,交易成功,2026120100001',
        '2026-12-02 09:00:00,收入,某科技公司,***,11月工资,收入,12500.00,招商银行,交易成功,2026120200002',
        '2026-12-03 10:00:00,其他,余额宝,***,收益发放,不计收支,1.20,余额宝,交易成功,2026120300003',
      ].join('\r\n');

      const gbkBuffer = iconv.encode(rawAlipayCsv, 'gb18030');
      const rows = importService.parseWechatOrAlipayCsv(gbkBuffer);

      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        source: 'ALIPAY',
        tradeNo: '2026120100001',
        type: 'EXPENSE',
        amount: 22.5,
        counterparty: '霸王茶姬',
      });
      expect(rows[1]).toMatchObject({
        source: 'ALIPAY',
        tradeNo: '2026120200002',
        type: 'INCOME',
        amount: 12500,
      });
    });

    it('导入微信支付 CSV 时应当按 externalTradeNo 幂等过滤已存在单号并准确更新微信账户余额', async () => {
      const wechatAccount = {
        id: '501',
        userId: '1',
        type: 'WECHAT',
        balance: 200,
        isArchived: false,
      };
      const savedTransactions: any[] = [];

      const dataSource = {
        transaction: jest.fn(async (cb: any) => {
          const manager = {
            create: (_E: any, payload: any) => payload,
            save: async (_E: any, target: any) => {
              if (Array.isArray(target)) {
                savedTransactions.push(...target);
              }
              return target;
            },
            findOne: async () => wechatAccount,
          };
          return cb(manager);
        }),
      };

      const coupleContext = {
        getContext: jest.fn(async () => ({ coupleSpace: { id: '50' } })),
      };
      const txRepo = {
        // 模拟单号 WX_001 已经在库里存在，验证幂等跳过
        find: jest.fn(async () => [{ externalTradeNo: 'WX_001' }]),
      };
      const accountRepo = {
        find: jest.fn(async () => [wechatAccount]),
      };
      const categoryRepo = {
        find: jest.fn(async () => [
          { id: '10', name: '餐饮美食', type: 'EXPENSE', isArchived: false },
          { id: '20', name: '红包转账', type: 'INCOME', isArchived: false },
        ]),
      };

      const importService = new ImportExportService(
        dataSource as any,
        {} as any,
        coupleContext as any,
        txRepo as any,
        accountRepo as any,
        categoryRepo as any,
      );

      const wechatCsv = [
        '微信支付账单明细',
        '----------------------微信支付账单明细列表--------------------',
        '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注',
        '2026-12-05 08:30:00,商户消费,麦当劳,早餐套餐,支出,¥18.50,零钱,支付成功,WX_001,M_01,/',
        '2026-12-05 18:15:00,商户消费,海底捞火锅,双人套餐,支出,¥138.00,零钱,支付成功,WX_002,M_02,/',
        '2026-12-06 10:00:00,微信红包,对象,七夕红包,收入,¥52.00,零钱,已存入零钱,WX_003,M_03,/',
      ].join('\n');

      const res = await importService.importCsv(
        '1',
        Buffer.from(wechatCsv, 'utf8'),
      );

      expect(res).toEqual({
        source: 'WECHAT',
        totalParsed: 3,
        importedCount: 2,
        skippedDuplicateCount: 1,
      });
      expect(savedTransactions).toHaveLength(2);
      // 原余额 200 - 138 + 52 = 114 元（已去重的 18.50 元不重复扣款）
      expect(wechatAccount.balance).toBe(114);
    });
  });
});
