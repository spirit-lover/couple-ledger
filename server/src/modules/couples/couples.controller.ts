import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import {
  BindCoupleDto,
  CouplesService,
  SyncHistoryDto,
  UpdateCoupleSpaceDto,
} from './couples.service';

/**
 * 情侣空间控制器：提供双人邀请码查询、扫码/输码绑定、纪念日修改与解绑接口
 */
@Controller('couples')
export class CouplesController {
  constructor(private readonly couplesService: CouplesService) {}

  /**
   * 查询当前用户的情侣空间绑定详情及伴侣资料
   */
  @Get('info')
  getInfo(@CurrentUser() user: AuthUserPayload) {
    return this.couplesService.getCoupleInfo(user.userId);
  }

  /**
   * 输入伴侣邀请码或扫码绑定情侣关系
   */
  @Post('bind')
  bind(@CurrentUser() user: AuthUserPayload, @Body() dto: BindCoupleDto) {
    return this.couplesService.bindPartner(user.userId, dto);
  }

  /**
   * 修改情侣空间名称与恋爱纪念日
   */
  @Patch('info')
  updateInfo(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: UpdateCoupleSpaceDto,
  ) {
    return this.couplesService.updateSpaceInfo(user.userId, dto);
  }

  /**
   * 一键补同步绑定前的历史账单至当前情侣空间
   */
  @Post('sync-history')
  syncHistory(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: SyncHistoryDto,
  ) {
    return this.couplesService.syncHistory(user.userId, dto?.scope || 'ALL');
  }

  /**
   * 解除当前情侣绑定关系
   */
  @Post('unbind')
  unbind(@CurrentUser() user: AuthUserPayload) {
    return this.couplesService.unbindPartner(user.userId);
  }
}
