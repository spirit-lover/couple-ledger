import * as iconv from 'iconv-lite';
import {
  decimalTransformer,
  fromCents,
  toCents,
} from './common/utils/transformers';
import { ImportExportService } from './modules/import-export/import-export.module';
import { RecurringService } from './modules/recurring/recurring.module';
import { TransactionsService } from './modules/transactions/transactions.service';

describe('Couple Ledger Backend Core Engine', () => {
  describe('金额精度与转换器校验', () => {
    it('应当精确处理 0.1 + 0.2 浮点累加并保留合法 0', () => {
      const sum = fromCents(toCents(0.1) + toCents(0.2));
      expect(sum).toBe(0.3);
      expect(decimalTransformer.from('0.00')).toBe(0);
      expect(decimalTransformer.from(null)).toBeNull();
      expect(decimalTransformer.to(0)).toBe('0.00');
    });
  });

  describe('资金账户余额与退款原子联动', () => {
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

    it('支出、转账与回滚应当严格保持资金账户零漂移', async () => {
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

      // 2. 从 101 转账 200 元至 102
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
      expect(accA.balance).toBe(211.35);
      expect(accB.balance).toBe(300);

      // 3. 删除转账回滚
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
      expect(accA.balance).toBe(411.35);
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

      // 退 30 元（累计 50 <= 60，允许）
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

      // 再退 15 元（累计 65 > 60，必须抛出异常拦截）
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

  describe('周期自动记账日期推算', () => {
    const recurringService = new RecurringService({} as any, {} as any);

    it('按月周期遇到 2 月短月应当安全收敛至月末最后一天', () => {
      const next = recurringService.computeNextDate('2026-01-31', 'MONTHLY', 31);
      expect(next).toBe('2026-02-28');
    });
  });

  describe('微信与支付宝 CSV 账单解析（含 GB18030 编码）', () => {
    const importService = new ImportExportService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    it('应当正确跳过前导说明行并解析 GB18030 编码的支付宝账单', () => {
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
  });
});
