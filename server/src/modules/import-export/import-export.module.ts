import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Module,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Response } from 'express';
import * as fs from 'fs';
import * as iconv from 'iconv-lite';
import { diskStorage } from 'multer';
import * as path from 'path';
import { DataSource, In, Repository } from 'typeorm';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { fromCents, toCents } from '../../common/utils/transformers';
import {
  AccountEntity,
  CategoryEntity,
  ExternalBillSource,
  TransactionEntity,
} from '../../entities';
import { CoupleContextService } from '../couples/couple-context.service';
import { CouplesModule } from '../couples/couples.module';
import { QueryTransactionsDto } from '../transactions/dto/transaction.dto';
import { TransactionsModule } from '../transactions/transactions.module';
import { TransactionsService } from '../transactions/transactions.service';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

interface ParsedExternalBillRow {
  source: ExternalBillSource;
  tradeNo: string;
  occurredAt: Date;
  type: 'EXPENSE' | 'INCOME';
  amount: number;
  counterparty: string;
  goods: string;
  rawCategoryHint: string;
}

/**
 * 凭证上传与微信/支付宝账单 CSV 导入导出服务
 */
@Injectable()
export class ImportExportService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly transactionsService: TransactionsService,
    private readonly coupleContext: CoupleContextService,
    @InjectRepository(TransactionEntity)
    private readonly txRepo: Repository<TransactionEntity>,
    @InjectRepository(AccountEntity)
    private readonly accountRepo: Repository<AccountEntity>,
    @InjectRepository(CategoryEntity)
    private readonly categoryRepo: Repository<CategoryEntity>,
  ) {}

  /**
   * 按标准 RFC 4180 解析单行 CSV，兼容引号包裹字段与逗号转义
   */
  parseCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  }

  /**
   * 自动探测 UTF-8 / GB18030 编码，跳过前导说明行并解析微信支付或支付宝导出的账单 CSV
   */
  parseWechatOrAlipayCsv(buffer: Buffer): ParsedExternalBillRow[] {
    let text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    if (
      text.includes('\uFFFD') ||
      (!text.includes('交易时间') && !text.includes('金额'))
    ) {
      text = iconv.decode(buffer, 'gb18030').replace(/^\uFEFF/, '');
    }

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    let headerIndex = -1;
    let headers: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('交易时间') && lines[i].includes('金额')) {
        headerIndex = i;
        headers = this.parseCsvLine(lines[i]);
        break;
      }
    }

    if (headerIndex === -1) {
      throw new BadRequestException(
        '未识别到有效的微信或支付宝账单表头（需包含“交易时间”与“金额”列）',
      );
    }

    const findCol = (...candidates: string[]) =>
      headers.findIndex((h) => candidates.some((c) => h.includes(c)));

    const idxTime = findCol('交易时间');
    const idxDir = findCol('收/支');
    const idxAmount = findCol('金额');
    const idxCounterparty = findCol('交易对方');
    const idxGoods = findCol('商品说明', '商品');
    const idxTradeNo = findCol('交易单号', '交易订单号');
    const idxTypeHint = findCol('交易分类', '交易类型');
    const idxStatus = findCol('当前状态', '交易状态');

    const isAlipay = headers.some(
      (h) => h.includes('交易订单号') || h.includes('交易分类'),
    );
    const source: ExternalBillSource = isAlipay ? 'ALIPAY' : 'WECHAT';

    const rows: ParsedExternalBillRow[] = [];

    for (let i = headerIndex + 1; i < lines.length; i++) {
      const cols = this.parseCsvLine(lines[i]);
      if (cols.length < 4) continue;

      const dirRaw = (cols[idxDir] || '').trim();
      if (dirRaw !== '支出' && dirRaw !== '收入') {
        // 跳过“不计收支”如零钱提现或退款关闭行
        continue;
      }

      const statusRaw = idxStatus >= 0 ? (cols[idxStatus] || '').trim() : '';
      if (
        statusRaw.includes('交易关闭') ||
        statusRaw.includes('已全额退款') ||
        statusRaw.includes('失败')
      ) {
        continue;
      }

      const amountStr = (cols[idxAmount] || '').replace(/[¥￥,\s]/g, '');
      const amount = Number(amountStr);
      if (!Number.isFinite(amount) || amount <= 0) {
        continue;
      }

      const dt = new Date((cols[idxTime] || '').trim());
      if (Number.isNaN(dt.getTime())) {
        continue;
      }

      const tradeNo =
        idxTradeNo >= 0
          ? (cols[idxTradeNo] || '').replace(/[\t"'`]/g, '').trim()
          : `${source}_${dt.getTime()}_${amount}`;

      rows.push({
        source,
        tradeNo,
        occurredAt: dt,
        type: dirRaw === '支出' ? 'EXPENSE' : 'INCOME',
        amount,
        counterparty: idxCounterparty >= 0 ? cols[idxCounterparty] || '' : '',
        goods: idxGoods >= 0 ? cols[idxGoods] || '' : '',
        rawCategoryHint: idxTypeHint >= 0 ? cols[idxTypeHint] || '' : '',
      });
    }

    return rows;
  }

  /**
   * 根据商户名称与商品说明智能匹配用户已有的收支分类
   */
  private matchCategoryId(
    row: ParsedExternalBillRow,
    categories: CategoryEntity[],
  ): string {
    const pool = categories.filter((c) => c.type === row.type && !c.isArchived);
    if (pool.length === 0) {
      throw new BadRequestException('当前账号缺少可用收支分类');
    }

    const text =
      `${row.rawCategoryHint} ${row.counterparty} ${row.goods}`.toLowerCase();

    const rules: Array<{ keywords: string[]; targetNamePart: string }> =
      row.type === 'EXPENSE'
        ? [
            {
              keywords: ['奶茶', '瑞幸', '星巴克', '喜茶', '霸王茶姬', '零食'],
              targetNamePart: '奶茶',
            },
            {
              keywords: ['餐', '美团', '饿了么', '饭', '面', '火锅', '麦当劳', '肯德基'],
              targetNamePart: '餐饮',
            },
            {
              keywords: ['地铁', '公交', '滴滴', '打车', '出行', '铁路', '12306', '加油'],
              targetNamePart: '交通',
            },
            {
              keywords: ['房租', '水费', '电费', '燃气', '物业', '宽带'],
              targetNamePart: '居住',
            },
            {
              keywords: ['药', '医院', '门诊', '体检'],
              targetNamePart: '医疗',
            },
            {
              keywords: ['电影', '游戏', '腾讯视频', '网易', '娱乐'],
              targetNamePart: '娱乐',
            },
            {
              keywords: ['酒店', '携程', '机票', '景区', '旅行'],
              targetNamePart: '旅行',
            },
            {
              keywords: ['超市', '淘宝', '京东', '拼多多', '商场', '百货'],
              targetNamePart: '购物',
            },
          ]
        : [
            { keywords: ['工资', '薪', '代发'], targetNamePart: '工资' },
            { keywords: ['理财', '基金', '利息', '收益'], targetNamePart: '理财' },
            { keywords: ['红包', '转账'], targetNamePart: '红包' },
          ];

    for (const rule of rules) {
      if (rule.keywords.some((kw) => text.includes(kw))) {
        const hit = pool.find((c) => c.name.includes(rule.targetNamePart));
        if (hit) return String(hit.id);
      }
    }

    return String(pool[0].id);
  }

  /**
   * 批量导入微信/支付宝 CSV 账单，按交易单号幂等防重并同步扣减/增加对应账户余额
   */
  async importCsv(userId: string, fileBuffer: Buffer) {
    const parsedRows = this.parseWechatOrAlipayCsv(fileBuffer);
    if (parsedRows.length === 0) {
      return {
        source: null,
        totalParsed: 0,
        importedCount: 0,
        skippedDuplicateCount: 0,
      };
    }

    const { coupleSpace } = await this.coupleContext.getContext(userId);
    const [accounts, categories] = await Promise.all([
      this.accountRepo.find({
        where: { userId: String(userId), isArchived: false },
        order: { sortOrder: 'ASC', id: 'ASC' },
      }),
      this.categoryRepo.find({
        where: { userId: String(userId), isArchived: false },
      }),
    ]);

    if (accounts.length === 0) {
      throw new BadRequestException('请先创建至少一个资金账户后再导入');
    }

    const source = parsedRows[0].source;
    const matchedAccount =
      accounts.find((a) =>
        source === 'WECHAT' ? a.type === 'WECHAT' : a.type === 'ALIPAY',
      ) || accounts[0];

    const tradeNos = parsedRows.map((r) => r.tradeNo).filter(Boolean);
    const existingTxs = tradeNos.length
      ? await this.txRepo.find({
          where: {
            userId: String(userId),
            externalTradeNo: In(tradeNos),
          },
          select: ['externalTradeNo'],
        })
      : [];
    const existingSet = new Set(
      existingTxs.map((t) => String(t.externalTradeNo)),
    );

    const toInsert = parsedRows.filter((r) => !existingSet.has(r.tradeNo));
    const skippedDuplicateCount = parsedRows.length - toInsert.length;

    if (toInsert.length > 0) {
      await this.dataSource.transaction(async (manager) => {
        let netDeltaCents = 0;
        const entities = toInsert.map((row) => {
          const cents = toCents(row.amount);
          netDeltaCents += row.type === 'INCOME' ? cents : -cents;
          const noteParts = [row.counterparty, row.goods]
            .map((s) => s.trim())
            .filter(Boolean);

          return manager.create(TransactionEntity, {
            userId: String(userId),
            coupleSpaceId: coupleSpace ? String(coupleSpace.id) : null,
            type: row.type,
            amount: row.amount,
            categoryId: this.matchCategoryId(row, categories),
            accountId: String(matchedAccount.id),
            targetAccountId: null,
            relatedTransactionId: null,
            refundedAmount: 0,
            ownership: 'PERSONAL',
            needAa: false,
            payerShareAmount: null,
            settlementId: null,
            isPrivate: false,
            occurredAt: row.occurredAt,
            note: noteParts.join(' - ').slice(0, 480),
            tags: [source === 'WECHAT' ? '微信导入' : '支付宝导入'],
            images: [],
            externalSource: source,
            externalTradeNo: row.tradeNo,
          });
        });

        await manager.save(TransactionEntity, entities);

        const lockedAcc = await manager.findOne(AccountEntity, {
          where: { id: String(matchedAccount.id) },
          lock: { mode: 'pessimistic_write' },
        });
        if (lockedAcc) {
          lockedAcc.balance = fromCents(
            toCents(lockedAcc.balance) + netDeltaCents,
          );
          await manager.save(AccountEntity, lockedAcc);
        }
      });
    }

    return {
      source,
      totalParsed: parsedRows.length,
      importedCount: toInsert.length,
      skippedDuplicateCount,
    };
  }

  /**
   * 导出带 UTF-8 BOM 的 Excel 兼容 CSV 账单文本（严格遵循三视角与私密账单隔离）
   */
  async buildExportCsv(userId: string, query: QueryTransactionsDto) {
    const { items } = await this.transactionsService.list(userId, query);

    const escapeCell = (val: unknown) => {
      const str = val === null || val === undefined ? '' : String(val);
      if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const typeLabelMap: Record<string, string> = {
      EXPENSE: '支出',
      INCOME: '收入',
      TRANSFER: '转账',
      REFUND: '退款',
    };

    const header = [
      '记账时间',
      '记录人',
      '类型',
      '分类',
      '金额(元)',
      '资金账户',
      '消费归属',
      '是否私密',
      '备注',
      '标签',
    ];

    const rows = items.map((item) => {
      const dt = new Date(item.occurredAt);
      const timeStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      const accountDesc =
        item.type === 'TRANSFER' && item.targetAccount
          ? `${item.account?.name || ''} -> ${item.targetAccount.name}`
          : item.account?.name || '';

      return [
        timeStr,
        item.recorder.nickname,
        typeLabelMap[item.type] || item.type,
        item.category?.name || (item.type === 'TRANSFER' ? '账户互转' : ''),
        item.amount.toFixed(2),
        accountDesc,
        item.ownership === 'SHARED' ? '共同消费' : '个人消费',
        item.isPrivate ? '是' : '否',
        item.note,
        (item.tags || []).join(';'),
      ]
        .map(escapeCell)
        .join(',');
    });

    // 附加 \uFEFF UTF-8 BOM 使 Windows Excel 双击打开不乱码
    return `\uFEFF${header.join(',')}\r\n${rows.join('\r\n')}`;
  }
}

@Controller()
export class ImportExportController {
  constructor(private readonly importExportService: ImportExportService) {}

  /**
   * 上传账单小票/凭证图片并返回静态访问相对路径
   */
  @Post('uploads/image')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: UPLOAD_DIR,
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname || '.jpg') || '.jpg';
          const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
          cb(null, unique);
        },
      }),
      limits: { fileSize: 8 * 1024 * 1024 },
    }),
  )
  uploadImage(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('请选择需要上传的图片文件');
    }
    return {
      url: `/uploads/${file.filename}`,
      filename: file.filename,
    };
  }

  /**
   * 上传并批量导入微信/支付宝 CSV 账单
   */
  @Post('import-export/import-csv')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  importCsv(
    @CurrentUser() user: AuthUserPayload,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException('请选择微信或支付宝导出的 CSV 账单文件');
    }
    return this.importExportService.importCsv(user.userId, file.buffer);
  }

  /**
   * 导出符合筛选条件的 CSV 账单文件（同时兼容 /import-export/export 与 /import-export/export-csv 路径）
   */
  @Get(['import-export/export', 'import-export/export-csv'])
  async exportCsv(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: QueryTransactionsDto,
    @Query('format') format: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const csvContent = await this.importExportService.buildExportCsv(
      user.userId,
      query,
    );
    const filename = `couple-ledger-${new Date().toISOString().slice(0, 10)}.csv`;

    if (format === 'json') {
      return {
        filename,
        csvContent,
      };
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.end(csvContent);
    return undefined;
  }
}

@Module({
  imports: [
    CouplesModule,
    TransactionsModule,
    TypeOrmModule.forFeature([
      TransactionEntity,
      AccountEntity,
      CategoryEntity,
    ]),
  ],
  controllers: [ImportExportController],
  providers: [ImportExportService],
  exports: [ImportExportService],
})
export class ImportExportModule {}
