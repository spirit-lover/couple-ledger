import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Post,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { DataSource, In, IsNull, Repository } from 'typeorm';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { fromCents, toCents } from '../../common/utils/transformers';
import { SettlementEntity, TransactionEntity } from '../../entities';
import { CoupleContextService } from '../couples/couple-context.service';
import { CouplesModule } from '../couples/couples.module';

export class ExecuteSettleDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

/**
 * AA 共同消费垫付与平账结算服务：
 * 精确计算情侣双方未结算共同账单的净应收/应付差额（扣除已退款金额），并支持一键生成结算单
 */
@Injectable()
export class SettlementsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly coupleContext: CoupleContextService,
    @InjectRepository(TransactionEntity)
    private readonly txRepo: Repository<TransactionEntity>,
    @InjectRepository(SettlementEntity)
    private readonly settlementRepo: Repository<SettlementEntity>,
  ) {}

  /**
   * 汇总当前情侣空间内所有未结算的 AA 共同消费账单与净差额关系
   */
  async getUnsettledSummary(userId: string) {
    const { user, coupleSpace, partner } =
      await this.coupleContext.getContext(userId);

    if (!coupleSpace || !partner) {
      return {
        isBound: false,
        unsettledCount: 0,
        totalSharedAmount: 0,
        myPaidTotal: 0,
        partnerPaidTotal: 0,
        netAmount: 0,
        direction: 'NONE' as const,
        fromUser: null,
        toUser: null,
        pendingBills: [],
        history: [],
      };
    }

    const pending = await this.txRepo.find({
      where: {
        coupleSpaceId: String(coupleSpace.id),
        type: 'EXPENSE',
        ownership: 'SHARED',
        needAa: true,
        isPrivate: false,
        settlementId: IsNull(),
      },
      order: { occurredAt: 'DESC', id: 'DESC' },
    });

    // partnerOwesMeCents > 0 代表伴侣净欠我；< 0 代表我净欠伴侣
    let partnerOwesMeCents = 0;
    let totalSharedCents = 0;
    let myPaidCents = 0;
    let partnerPaidCents = 0;

    const myId = String(user.id);
    const partnerId = String(partner.id);

    const pendingBills = pending.map((tx) => {
      // 若该笔支出发生过部分或全额退款，按实际净支出比例折算双方分摊额
      const rawAmountCents = toCents(tx.amount);
      const refundedCents = Math.min(rawAmountCents, toCents(tx.refundedAmount));
      const effectiveCents = Math.max(0, rawAmountCents - refundedCents);

      const rawPayerShareCents =
        tx.payerShareAmount !== null && tx.payerShareAmount !== undefined
          ? toCents(tx.payerShareAmount)
          : Math.round(rawAmountCents / 2);

      const effectivePayerShareCents =
        rawAmountCents > 0
          ? Math.round((rawPayerShareCents * effectiveCents) / rawAmountCents)
          : 0;
      const otherShareCents = Math.max(
        0,
        effectiveCents - effectivePayerShareCents,
      );

      totalSharedCents += effectiveCents;

      if (String(tx.userId) === myId) {
        myPaidCents += effectiveCents;
        partnerOwesMeCents += otherShareCents;
      } else if (String(tx.userId) === partnerId) {
        partnerPaidCents += effectiveCents;
        partnerOwesMeCents -= otherShareCents;
      }

      return {
        id: String(tx.id),
        payerId: String(tx.userId),
        payerNickname:
          String(tx.userId) === myId ? user.nickname : partner.nickname,
        effectiveAmount: fromCents(effectiveCents),
        otherOwesAmount: fromCents(otherShareCents),
        note: tx.note,
        occurredAt: tx.occurredAt,
      };
    });

    let direction: 'PARTNER_OWES_ME' | 'I_OWE_PARTNER' | 'BALANCED' =
      'BALANCED';
    let fromUser: { id: string; nickname: string } | null = null;
    let toUser: { id: string; nickname: string } | null = null;

    if (partnerOwesMeCents > 0) {
      direction = 'PARTNER_OWES_ME';
      fromUser = { id: partnerId, nickname: partner.nickname };
      toUser = { id: myId, nickname: user.nickname };
    } else if (partnerOwesMeCents < 0) {
      direction = 'I_OWE_PARTNER';
      fromUser = { id: myId, nickname: user.nickname };
      toUser = { id: partnerId, nickname: partner.nickname };
    }

    const history = await this.settlementRepo.find({
      where: { coupleSpaceId: String(coupleSpace.id) },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: 20,
    });

    return {
      isBound: true,
      unsettledCount: pending.length,
      totalSharedAmount: fromCents(totalSharedCents),
      myPaidTotal: fromCents(myPaidCents),
      partnerPaidTotal: fromCents(partnerPaidCents),
      netAmount: fromCents(Math.abs(partnerOwesMeCents)),
      direction,
      fromUser,
      toUser,
      pendingBills,
      history: history.map((h) => ({
        ...h,
        id: String(h.id),
        coupleSpaceId: String(h.coupleSpaceId),
        fromUserId: h.fromUserId ? String(h.fromUserId) : null,
        toUserId: h.toUserId ? String(h.toUserId) : null,
        createdByUserId: String(h.createdByUserId),
      })),
    };
  }

  /**
   * 执行一键 AA 平账：将当前未结算共同账单批量归档至新建的 Settlement 记录下
   */
  async settleAll(userId: string, dto: ExecuteSettleDto) {
    const summary = await this.getUnsettledSummary(userId);
    if (!summary.isBound) {
      throw new BadRequestException('当前尚未绑定情侣空间');
    }
    if (summary.unsettledCount === 0) {
      throw new BadRequestException('当前没有待平账的共同消费账单');
    }

    const { coupleSpace } = await this.coupleContext.getContext(userId);
    if (!coupleSpace) {
      throw new BadRequestException('情侣空间无效');
    }

    const billIds = summary.pendingBills.map((b) => String(b.id));

    await this.dataSource.transaction(async (manager) => {
      const settlement = manager.create(SettlementEntity, {
        coupleSpaceId: String(coupleSpace.id),
        fromUserId: summary.fromUser ? String(summary.fromUser.id) : null,
        toUserId: summary.toUser ? String(summary.toUser.id) : null,
        netAmount: summary.netAmount,
        totalSharedAmount: summary.totalSharedAmount,
        transactionCount: summary.unsettledCount,
        note: dto.note?.trim() || '情侣共同消费一键平账',
        createdByUserId: String(userId),
      });
      const saved = await manager.save(SettlementEntity, settlement);

      await manager.update(
        TransactionEntity,
        { id: In(billIds), settlementId: IsNull() },
        { settlementId: String(saved.id) },
      );
    });

    return this.getUnsettledSummary(userId);
  }
}

@Controller('settlements')
export class SettlementsController {
  constructor(private readonly settlementsService: SettlementsService) {}

  @Get('summary')
  getSummary(@CurrentUser() user: AuthUserPayload) {
    return this.settlementsService.getUnsettledSummary(user.userId);
  }

  @Post('settle')
  settle(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: ExecuteSettleDto,
  ) {
    return this.settlementsService.settleAll(user.userId, dto);
  }
}

@Module({
  imports: [
    CouplesModule,
    TypeOrmModule.forFeature([TransactionEntity, SettlementEntity]),
  ],
  controllers: [SettlementsController],
  providers: [SettlementsService],
})
export class SettlementsModule {}
