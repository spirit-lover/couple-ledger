import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AuthUserPayload,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { UserEntity } from '../../entities';
import {
  AnalyticsService,
  OptionalAnalyticsAuthContext,
} from './analytics.service';
import {
  AnalyticsEventsQueryDto,
  AnalyticsSummaryQueryDto,
  BatchTrackEventsDto,
} from './dto/analytics.dto';

@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly jwtService: JwtService,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
  ) {}

  /**
   * 可选解析 Bearer Token：
   * 埋点上报允许匿名调用（例如冷启动、登录页），但如果携带了有效登录态则自动关联可信 userId 与 coupleSpaceId；
   * 若 Token 过期或非法则静默降级为匿名上报，绝不抛 401 打断前端业务。
   */
  private async resolveOptionalAuth(
    authorization?: string,
  ): Promise<OptionalAnalyticsAuthContext | null> {
    if (!authorization || !authorization.startsWith('Bearer ')) {
      return null;
    }
    const token = authorization.slice(7).trim();
    if (!token) {
      return null;
    }
    try {
      const payload = await this.jwtService.verifyAsync<{
        sub?: string | number;
      }>(token);
      if (!payload?.sub) {
        return null;
      }
      const userId = String(payload.sub);
      const user = await this.userRepo.findOne({
        where: { id: userId },
        select: ['id', 'coupleSpaceId'],
      });
      if (!user) {
        return null;
      }
      return {
        userId: String(user.id),
        coupleSpaceId: user.coupleSpaceId ? String(user.coupleSpaceId) : null,
      };
    } catch {
      return null;
    }
  }

  /**
   * 批量上报埋点事件（公开接口，支持可选 JWT 身份关联）
   */
  @Public()
  @Post('events')
  async trackBatch(
    @Body() dto: BatchTrackEventsDto,
    @Headers('authorization') authorization?: string,
  ) {
    const authContext = await this.resolveOptionalAuth(authorization);
    return this.analyticsService.ingestBatch(dto, authContext);
  }

  /**
   * 获取埋点聚合统计（需登录，默认仅返回当前用户或所属情侣空间数据）
   */
  @Get('summary')
  getSummary(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: AnalyticsSummaryQueryDto,
  ) {
    return this.analyticsService.getSummary(user.userId, query);
  }

  /**
   * 分页检索埋点事件明细（需登录，便于联调与排查）
   */
  @Get('events')
  listEvents(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: AnalyticsEventsQueryDto,
  ) {
    return this.analyticsService.listEvents(user.userId, query);
  }
}
