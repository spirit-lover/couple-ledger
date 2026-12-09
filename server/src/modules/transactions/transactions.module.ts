import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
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
import { CouplesModule } from '../couples/couples.module';
import {
  CreateTransactionDto,
  QueryTransactionsDto,
  UpdateTransactionDto,
  ViewScope,
} from './dto/transaction.dto';
import { TransactionsService } from './transactions.service';

/**
 * 账单核心控制器：提供记账创建、编辑、删除、三视角筛选检索、日历视图及私密公开切换接口
 */
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: QueryTransactionsDto,
  ) {
    return this.transactionsService.list(user.userId, query);
  }

  @Get('calendar')
  calendar(
    @CurrentUser() user: AuthUserPayload,
    @Query('yearMonth') yearMonth: string,
    @Query('viewScope') viewScope?: ViewScope,
  ) {
    return this.transactionsService.getMonthlyCalendar(
      user.userId,
      yearMonth,
      viewScope,
    );
  }

  @Get('private-vault')
  privateVault(@CurrentUser() user: AuthUserPayload) {
    return this.transactionsService.listPrivateVault(user.userId);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.transactionsService.getDetail(user.userId, id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CreateTransactionDto,
  ) {
    return this.transactionsService.create(user.userId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateTransactionDto,
  ) {
    return this.transactionsService.update(user.userId, id, dto);
  }

  @Patch(':id/toggle-privacy')
  togglePrivacy(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.transactionsService.togglePrivacy(user.userId, id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.transactionsService.remove(user.userId, id);
  }
}

@Module({
  imports: [
    CouplesModule,
    TypeOrmModule.forFeature([
      TransactionEntity,
      CategoryEntity,
      UserEntity,
      TransactionReactionEntity,
      TransactionCommentEntity,
    ]),
  ],
  controllers: [TransactionsController],
  providers: [TransactionsService],
  exports: [TransactionsService],
})
export class TransactionsModule {}
