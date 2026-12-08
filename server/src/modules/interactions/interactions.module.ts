import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Repository } from 'typeorm';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import {
  TransactionCommentEntity,
  TransactionReactionEntity,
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

/**
 * 账单互动服务：支持情侣对彼此可见的账单发送表情反应（再次点击同一表情取消）与评论留言
 */
@Injectable()
export class InteractionsService {
  constructor(
    private readonly transactionsService: TransactionsService,
    @InjectRepository(TransactionReactionEntity)
    private readonly reactionRepo: Repository<TransactionReactionEntity>,
    @InjectRepository(TransactionCommentEntity)
    private readonly commentRepo: Repository<TransactionCommentEntity>,
  ) {}

  /**
   * 切换或更新用户对指定账单的表情点赞（复用 getDetail 做统一可见性与私密账单权限校验）
   */
  async toggleReaction(userId: string, txId: string, dto: ToggleReactionDto) {
    await this.transactionsService.getDetail(userId, txId);
    const cleanEmoji = dto.emoji.trim();
    if (!cleanEmoji) {
      throw new BadRequestException('表情不能为空');
    }

    const existing = await this.reactionRepo.findOne({
      where: { transactionId: String(txId), userId: String(userId) },
    });

    if (existing) {
      if (existing.emoji === cleanEmoji) {
        await this.reactionRepo.remove(existing);
      } else {
        existing.emoji = cleanEmoji;
        await this.reactionRepo.save(existing);
      }
    } else {
      const created = this.reactionRepo.create({
        transactionId: String(txId),
        userId: String(userId),
        emoji: cleanEmoji,
      });
      await this.reactionRepo.save(created);
    }

    return this.transactionsService.getDetail(userId, txId);
  }

  /**
   * 在可见账单下新增一条评论留言
   */
  async addComment(userId: string, txId: string, dto: CreateCommentDto) {
    await this.transactionsService.getDetail(userId, txId);
    const cleanContent = dto.content.trim();
    if (!cleanContent) {
      throw new BadRequestException('评论内容不能为空');
    }
    const entity = this.commentRepo.create({
      transactionId: String(txId),
      userId: String(userId),
      content: cleanContent,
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
}

@Controller('transactions')
export class InteractionsController {
  constructor(private readonly interactionsService: InteractionsService) {}

  @Post(':id/reactions')
  toggleReaction(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: ToggleReactionDto,
  ) {
    return this.interactionsService.toggleReaction(user.userId, id, dto);
  }

  @Post(':id/comments')
  addComment(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.interactionsService.addComment(user.userId, id, dto);
  }

  @Delete('comments/:commentId')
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
      TransactionReactionEntity,
      TransactionCommentEntity,
    ]),
  ],
  controllers: [InteractionsController],
  providers: [InteractionsService],
})
export class InteractionsModule {}
