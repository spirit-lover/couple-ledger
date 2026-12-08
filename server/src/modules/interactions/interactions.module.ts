import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { In, Not, Repository } from 'typeorm';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import {
  CategoryEntity,
  TransactionCommentEntity,
  TransactionEntity,
  TransactionReactionEntity,
  UserEntity,
} from '../../entities';
import { TransactionsModule } from '../transactions/transactions.module';
import { TransactionsService } from '../transactions/transactions.service';

export class ToggleReactionDto {
  @IsString({ message: '请选择有效的互动表情' })
  @IsNotEmpty({ message: '表情不能为空' })
  @MaxLength(16)
  emoji: string;
}

export class CreateCommentDto {
  @IsString({ message: '请输入评论内容' })
  @IsNotEmpty({ message: '评论内容不能为空' })
  @MaxLength(300, { message: '单条评论最多 300 字' })
  content: string;
}

export class MarkInteractionsReadDto {
  @IsOptional()
  @IsString()
  transactionId?: string;
}

export interface InteractionFeedItem {
  id: string;
  kind: 'REACTION' | 'COMMENT';
  transactionId: string;
  actorId: string;
  actorNickname: string;
  emoji: string | null;
  content: string | null;
  billCategoryName: string;
  billCategoryIcon: string;
  billAmount: number;
  billNote: string;
  isRead: boolean;
  createdAt: Date;
}

/**
 * 账单互动服务：
 * 支持情侣对彼此可见的账单发送表情反应（再次点击同一表情取消）、发表/删除评论留言，以及查询未读互动消息动态与一键已读
 */
@Injectable()
export class InteractionsService {
  constructor(
    private readonly transactionsService: TransactionsService,
    @InjectRepository(TransactionEntity)
    private readonly txRepo: Repository<TransactionEntity>,
    @InjectRepository(CategoryEntity)
    private readonly catRepo: Repository<CategoryEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(TransactionReactionEntity)
    private readonly reactionRepo: Repository<TransactionReactionEntity>,
    @InjectRepository(TransactionCommentEntity)
    private readonly commentRepo: Repository<TransactionCommentEntity>,
  ) {}

  /**
   * 切换或更新用户对指定账单的表情点赞（复用 getDetail 做统一可见性与私密账单权限校验）
   */
  async toggleReaction(userId: string, txId: string, dto: ToggleReactionDto) {
    const txDetail = await this.transactionsService.getDetail(userId, txId);
    const cleanEmoji = dto.emoji.trim();
    if (!cleanEmoji) {
      throw new BadRequestException('表情不能为空');
    }

    // 本人给自己的账单点表情无需记为未读，伴侣互动则记为未读以触发提醒
    const isSelfBill = String(txDetail.userId) === String(userId);

    const existing = await this.reactionRepo.findOne({
      where: { transactionId: String(txId), userId: String(userId) },
    });

    if (existing) {
      if (existing.emoji === cleanEmoji) {
        await this.reactionRepo.remove(existing);
      } else {
        existing.emoji = cleanEmoji;
        existing.isRead = isSelfBill;
        await this.reactionRepo.save(existing);
      }
    } else {
      const created = this.reactionRepo.create({
        transactionId: String(txId),
        userId: String(userId),
        emoji: cleanEmoji,
        isRead: isSelfBill,
      });
      await this.reactionRepo.save(created);
    }

    return this.transactionsService.getDetail(userId, txId);
  }

  /**
   * 在可见账单下新增一条评论留言
   */
  async addComment(userId: string, txId: string, dto: CreateCommentDto) {
    const txDetail = await this.transactionsService.getDetail(userId, txId);
    const cleanContent = dto.content.trim();
    if (!cleanContent) {
      throw new BadRequestException('评论内容不能为空');
    }
    const isSelfBill = String(txDetail.userId) === String(userId);
    const entity = this.commentRepo.create({
      transactionId: String(txId),
      userId: String(userId),
      content: cleanContent,
      isRead: isSelfBill,
    });
    await this.commentRepo.save(entity);
    return this.transactionsService.getDetail(userId, txId);
  }

  /**
   * 删除本人发布的评论留言
   */
  async removeComment(userId: string, commentId: string) {
    const comment = await this.commentRepo.findOne({
      where: { id: String(commentId) },
    });
    if (!comment) {
      throw new NotFoundException('未找到该评论');
    }
    if (String(comment.userId) !== String(userId)) {
      throw new ForbiddenException('仅评论发布人本人可删除评论');
    }
    const txId = String(comment.transactionId);
    await this.commentRepo.remove(comment);
    return this.transactionsService.getDetail(userId, txId);
  }

  /**
   * 查询本人记录的账单所收到的伴侣表情点赞与评论留言动态列表，并统计未读总数
   */
  async getUnreadAndRecentFeed(userId: string) {
    const myBills = await this.txRepo.find({
      where: { userId: String(userId) },
      select: ['id', 'categoryId', 'amount', 'note', 'type'],
    });
    if (myBills.length === 0) {
      return {
        unreadCount: 0,
        items: [] as InteractionFeedItem[],
      };
    }

    const billMap = new Map(myBills.map((b) => [String(b.id), b]));
    const myBillIds = Array.from(billMap.keys());

    const [reactions, comments] = await Promise.all([
      this.reactionRepo.find({
        where: {
          transactionId: In(myBillIds),
          userId: Not(String(userId)),
        },
        order: { createdAt: 'DESC', id: 'DESC' },
        take: 30,
      }),
      this.commentRepo.find({
        where: {
          transactionId: In(myBillIds),
          userId: Not(String(userId)),
        },
        order: { createdAt: 'DESC', id: 'DESC' },
        take: 30,
      }),
    ]);

    const [unreadReactions, unreadComments] = await Promise.all([
      this.reactionRepo.count({
        where: {
          transactionId: In(myBillIds),
          userId: Not(String(userId)),
          isRead: false,
        },
      }),
      this.commentRepo.count({
        where: {
          transactionId: In(myBillIds),
          userId: Not(String(userId)),
          isRead: false,
        },
      }),
    ]);

    const actorIds = Array.from(
      new Set([
        ...reactions.map((r) => String(r.userId)),
        ...comments.map((c) => String(c.userId)),
      ]),
    );
    const catIds = Array.from(
      new Set(
        myBills.map((b) => b.categoryId).filter(Boolean) as string[],
      ),
    );

    const [actors, cats] = await Promise.all([
      actorIds.length
        ? this.userRepo.find({ where: { id: In(actorIds) } })
        : Promise.resolve([]),
      catIds.length
        ? this.catRepo.find({ where: { id: In(catIds) } })
        : Promise.resolve([]),
    ]);

    const actorMap = new Map(actors.map((u) => [String(u.id), u]));
    const catMap = new Map(cats.map((c) => [String(c.id), c]));

    const feed: InteractionFeedItem[] = [];

    for (const r of reactions) {
      const bill = billMap.get(String(r.transactionId));
      if (!bill) continue;
      const cat = bill.categoryId ? catMap.get(String(bill.categoryId)) : null;
      const actor = actorMap.get(String(r.userId));
      feed.push({
        id: `R_${r.id}`,
        kind: 'REACTION',
        transactionId: String(r.transactionId),
        actorId: String(r.userId),
        actorNickname: actor?.nickname || '伴侣',
        emoji: r.emoji,
        content: null,
        billCategoryName:
          cat?.name || (bill.type === 'TRANSFER' ? '账户互转' : '账单'),
        billCategoryIcon: cat?.icon || '📝',
        billAmount: bill.amount,
        billNote: bill.note || '',
        isRead: Boolean(r.isRead),
        createdAt: r.createdAt,
      });
    }

    for (const c of comments) {
      const bill = billMap.get(String(c.transactionId));
      if (!bill) continue;
      const cat = bill.categoryId ? catMap.get(String(bill.categoryId)) : null;
      const actor = actorMap.get(String(c.userId));
      feed.push({
        id: `C_${c.id}`,
        kind: 'COMMENT',
        transactionId: String(c.transactionId),
        actorId: String(c.userId),
        actorNickname: actor?.nickname || '伴侣',
        emoji: null,
        content: c.content,
        billCategoryName:
          cat?.name || (bill.type === 'TRANSFER' ? '账户互转' : '账单'),
        billCategoryIcon: cat?.icon || '📝',
        billAmount: bill.amount,
        billNote: bill.note || '',
        isRead: Boolean(c.isRead),
        createdAt: c.createdAt,
      });
    }

    feed.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return {
      unreadCount: unreadReactions + unreadComments,
      items: feed.slice(0, 20),
    };
  }

  /**
   * 将本人账单下收到的所有未读互动（或指定单笔账单的未读互动）批量标记为已读
   */
  async markRead(userId: string, transactionId?: string) {
    const whereBill: Record<string, unknown> = { userId: String(userId) };
    if (transactionId) {
      whereBill.id = String(transactionId);
    }
    const targetBills = await this.txRepo.find({
      where: whereBill,
      select: ['id'],
    });
    if (targetBills.length === 0) {
      return this.getUnreadAndRecentFeed(userId);
    }
    const targetIds = targetBills.map((b) => String(b.id));

    await Promise.all([
      this.reactionRepo.update(
        {
          transactionId: In(targetIds),
          userId: Not(String(userId)),
          isRead: false,
        },
        { isRead: true },
      ),
      this.commentRepo.update(
        {
          transactionId: In(targetIds),
          userId: Not(String(userId)),
          isRead: false,
        },
        { isRead: true },
      ),
    ]);

    return this.getUnreadAndRecentFeed(userId);
  }
}

@Controller()
export class InteractionsController {
  constructor(private readonly interactionsService: InteractionsService) {}

  /**
   * 查询未读与最近情侣账单互动消息列表
   */
  @Get('interactions/unread')
  getUnread(@CurrentUser() user: AuthUserPayload) {
    return this.interactionsService.getUnreadAndRecentFeed(user.userId);
  }

  /**
   * 一键标记互动消息为已读
   */
  @Post('interactions/mark-read')
  markRead(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: MarkInteractionsReadDto,
  ) {
    return this.interactionsService.markRead(user.userId, dto?.transactionId);
  }

  @Post('transactions/:id/reactions')
  toggleReaction(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: ToggleReactionDto,
  ) {
    return this.interactionsService.toggleReaction(user.userId, id, dto);
  }

  @Post('transactions/:id/comments')
  addComment(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.interactionsService.addComment(user.userId, id, dto);
  }

  @Delete('transactions/comments/:commentId')
  removeComment(
    @CurrentUser() user: AuthUserPayload,
    @Param('commentId') commentId: string,
  ) {
    return this.interactionsService.removeComment(user.userId, commentId);
  }
}

@Module({
  imports: [
    TransactionsModule,
    TypeOrmModule.forFeature([
      TransactionEntity,
      CategoryEntity,
      UserEntity,
      TransactionReactionEntity,
      TransactionCommentEntity,
    ]),
  ],
  controllers: [InteractionsController],
  providers: [InteractionsService],
  exports: [InteractionsService],
})
export class InteractionsModule {}
