import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import {
  AnalyticsEventEntity,
  AnalyticsProperties,
  UserEntity,
} from '../../entities';
import {
  AnalyticsEventsQueryDto,
  AnalyticsSummaryQueryDto,
  BatchTrackEventsDto,
} from './dto/analytics.dto';

export interface OptionalAnalyticsAuthContext {
  userId: string;
  coupleSpaceId: string | null;
}

export interface AnalyticsIngestResult {
  accepted: number;
  ignored: number;
  total: number;
}

export interface AnalyticsSummaryResult {
  scope: 'mine' | 'couple';
  startDate: string;
  endDate: string;
  overview: {
    totalEvents: number;
    pageViews: number;
    actionEvents: number;
    uniqueSessions: number;
    activeDays: number;
  };
  byEvent: Array<{
    eventName: string;
    eventType: string;
    count: number;
  }>;
  byPage: Array<{
    pageName: string;
    views: number;
    avgDurationMs: number;
  }>;
  dailyTrend: Array<{
    date: string;
    totalEvents: number;
    pageViews: number;
    actionEvents: number;
  }>;
}

/**
 * 净化事件自定义属性：过滤敏感键名并限制序列化体积，避免异常大对象写入数据库
 */
function sanitizeProperties(
  raw?: Record<string, unknown> | null,
): AnalyticsProperties | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const forbiddenPattern =
    /(password|token|secret|cookie|authorization|note|amount)/i;
  const cleaned: AnalyticsProperties = {};
  for (const [key, value] of Object.entries(raw)) {
    if (forbiddenPattern.test(key)) {
      continue;
    }
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      cleaned[key] =
        typeof value === 'string' ? value.slice(0, 128) : value;
    }
  }
  if (Object.keys(cleaned).length === 0) {
    return null;
  }
  const serialized = JSON.stringify(cleaned);
  return serialized.length <= 2048 ? cleaned : null;
}

function parseClientTime(raw: string): Date {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return new Date();
  }
  return parsed;
}

function resolveDateRange(
  startDate?: string,
  endDate?: string,
): { start: Date; end: Date; startLabel: string; endLabel: string } {
  const now = new Date();
  const end = endDate
    ? /^\d{4}-\d{2}-\d{2}$/.test(endDate)
      ? new Date(`${endDate}T23:59:59.999`)
      : new Date(endDate)
    : now;
  const safeEnd = Number.isNaN(end.getTime()) ? now : end;

  const defaultStart = new Date(safeEnd.getTime() - 29 * 24 * 60 * 60 * 1000);
  defaultStart.setHours(0, 0, 0, 0);

  const start = startDate
    ? /^\d{4}-\d{2}-\d{2}$/.test(startDate)
      ? new Date(`${startDate}T00:00:00.000`)
      : new Date(startDate)
    : defaultStart;
  const safeStart = Number.isNaN(start.getTime()) ? defaultStart : start;

  return {
    start: safeStart,
    end: safeEnd,
    startLabel: safeStart.toISOString(),
    endLabel: safeEnd.toISOString(),
  };
}

/**
 * 埋点核心服务：负责批量幂等入库、按用户/情侣空间聚合统计、明细分页查询与过期数据定时清理
 */
@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    @InjectRepository(AnalyticsEventEntity)
    private readonly eventRepo: Repository<AnalyticsEventEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    private readonly configService: ConfigService,
  ) {}

  /**
   * 批量幂等写入埋点事件（基于 event_id 唯一索引 + INSERT IGNORE）
   */
  async ingestBatch(
    dto: BatchTrackEventsDto,
    authContext?: OptionalAnalyticsAuthContext | null,
  ): Promise<AnalyticsIngestResult> {
    const rows = dto.events.map((item) => ({
      eventId: item.eventId.trim(),
      eventName: item.eventName.trim(),
      eventType: item.eventType,
      userId: authContext?.userId ?? null,
      coupleSpaceId: authContext?.coupleSpaceId ?? null,
      anonymousId: item.anonymousId.trim(),
      sessionId: item.sessionId.trim(),
      pageName: item.pageName ? item.pageName.trim() : null,
      durationMs:
        typeof item.durationMs === 'number' && Number.isFinite(item.durationMs)
          ? Math.max(0, Math.round(item.durationMs))
          : null,
      platform: item.platform,
      appVersion: item.appVersion.trim(),
      osVersion: item.osVersion ? item.osVersion.trim() : null,
      properties: sanitizeProperties(item.properties),
      clientTime: parseClientTime(item.clientTime),
    }));

    if (rows.length === 0) {
      return { accepted: 0, ignored: 0, total: 0 };
    }

    const result = await this.eventRepo
      .createQueryBuilder()
      .insert()
      .into(AnalyticsEventEntity)
      .values(rows)
      .orIgnore()
      .execute();

    const affectedRows =
      typeof (result.raw as { affectedRows?: number } | undefined)
        ?.affectedRows === 'number'
        ? (result.raw as { affectedRows: number }).affectedRows
        : rows.length;
    const accepted = Math.min(rows.length, Math.max(0, affectedRows));
    const ignored = Math.max(0, rows.length - accepted);

    return {
      accepted,
      ignored,
      total: rows.length,
    };
  }

  /**
   * 根据 userId 补全情侣空间上下文，确保用户只能访问自身或所属情侣空间的埋点统计
   */
  private async resolveScopeFilter(
    userId: string,
    requestedScope?: 'mine' | 'couple',
  ): Promise<{
    effectiveScope: 'mine' | 'couple';
    coupleSpaceId: string | null;
  }> {
    if (requestedScope === 'couple') {
      const user = await this.userRepo.findOne({
        where: { id: String(userId) },
        select: ['id', 'coupleSpaceId'],
      });
      if (user?.coupleSpaceId) {
        return {
          effectiveScope: 'couple',
          coupleSpaceId: String(user.coupleSpaceId),
        };
      }
    }
    return {
      effectiveScope: 'mine',
      coupleSpaceId: null,
    };
  }

  private applyCommonFilters(
    qb: SelectQueryBuilder<AnalyticsEventEntity>,
    params: {
      userId: string;
      effectiveScope: 'mine' | 'couple';
      coupleSpaceId: string | null;
      start: Date;
      end: Date;
      platform?: string;
    },
  ) {
    if (params.effectiveScope === 'couple' && params.coupleSpaceId) {
      qb.andWhere('e.couple_space_id = :coupleSpaceId', {
        coupleSpaceId: params.coupleSpaceId,
      });
    } else {
      qb.andWhere('e.user_id = :userId', { userId: String(params.userId) });
    }
    qb.andWhere('e.client_time BETWEEN :start AND :end', {
      start: params.start,
      end: params.end,
    });
    if (params.platform) {
      qb.andWhere('e.platform = :platform', { platform: params.platform });
    }
    return qb;
  }

  /**
   * 聚合查询：输出总览、事件分布、页面 PV 与平均停留时长、按日趋势
   */
  async getSummary(
    userId: string,
    query: AnalyticsSummaryQueryDto,
  ): Promise<AnalyticsSummaryResult> {
    const { start, end, startLabel, endLabel } = resolveDateRange(
      query.startDate,
      query.endDate,
    );
    const { effectiveScope, coupleSpaceId } = await this.resolveScopeFilter(
      userId,
      query.scope,
    );
    const filterParams = {
      userId,
      effectiveScope,
      coupleSpaceId,
      start,
      end,
      platform: query.platform,
    };

    const overviewRaw = await this.applyCommonFilters(
      this.eventRepo
        .createQueryBuilder('e')
        .select('COUNT(*)', 'totalEvents')
        .addSelect(
          "SUM(CASE WHEN e.event_name = 'page_view' THEN 1 ELSE 0 END)",
          'pageViews',
        )
        .addSelect(
          "SUM(CASE WHEN e.event_type = 'action' THEN 1 ELSE 0 END)",
          'actionEvents',
        )
        .addSelect('COUNT(DISTINCT e.session_id)', 'uniqueSessions')
        .addSelect('COUNT(DISTINCT DATE(e.client_time))', 'activeDays'),
      filterParams,
    ).getRawOne();

    const byEventRaw = await this.applyCommonFilters(
      this.eventRepo
        .createQueryBuilder('e')
        .select('e.event_name', 'eventName')
        .addSelect('e.event_type', 'eventType')
        .addSelect('COUNT(*)', 'count')
        .groupBy('e.event_name')
        .addGroupBy('e.event_type')
        .orderBy('count', 'DESC')
        .limit(30),
      filterParams,
    ).getRawMany();

    const byPageRaw = await this.applyCommonFilters(
      this.eventRepo
        .createQueryBuilder('e')
        .select('e.page_name', 'pageName')
        .addSelect(
          "SUM(CASE WHEN e.event_name = 'page_view' THEN 1 ELSE 0 END)",
          'views',
        )
        .addSelect(
          "AVG(CASE WHEN e.event_name = 'page_leave' AND e.duration_ms IS NOT NULL THEN e.duration_ms ELSE NULL END)",
          'avgDurationMs',
        )
        .where('e.page_name IS NOT NULL')
        .groupBy('e.page_name')
        .orderBy('views', 'DESC'),
      filterParams,
    ).getRawMany();

    const dailyTrendRaw = await this.applyCommonFilters(
      this.eventRepo
        .createQueryBuilder('e')
        .select("DATE_FORMAT(e.client_time, '%Y-%m-%d')", 'date')
        .addSelect('COUNT(*)', 'totalEvents')
        .addSelect(
          "SUM(CASE WHEN e.event_name = 'page_view' THEN 1 ELSE 0 END)",
          'pageViews',
        )
        .addSelect(
          "SUM(CASE WHEN e.event_type = 'action' THEN 1 ELSE 0 END)",
          'actionEvents',
        )
        .groupBy("DATE_FORMAT(e.client_time, '%Y-%m-%d')")
        .orderBy('date', 'ASC'),
      filterParams,
    ).getRawMany();

    return {
      scope: effectiveScope,
      startDate: startLabel,
      endDate: endLabel,
      overview: {
        totalEvents: Number(overviewRaw?.totalEvents || 0),
        pageViews: Number(overviewRaw?.pageViews || 0),
        actionEvents: Number(overviewRaw?.actionEvents || 0),
        uniqueSessions: Number(overviewRaw?.uniqueSessions || 0),
        activeDays: Number(overviewRaw?.activeDays || 0),
      },
      byEvent: byEventRaw.map((row) => ({
        eventName: String(row.eventName),
        eventType: String(row.eventType),
        count: Number(row.count || 0),
      })),
      byPage: byPageRaw.map((row) => ({
        pageName: String(row.pageName),
        views: Number(row.views || 0),
        avgDurationMs: Math.round(Number(row.avgDurationMs || 0)),
      })),
      dailyTrend: dailyTrendRaw.map((row) => ({
        date: String(row.date),
        totalEvents: Number(row.totalEvents || 0),
        pageViews: Number(row.pageViews || 0),
        actionEvents: Number(row.actionEvents || 0),
      })),
    };
  }

  /**
   * 分页查询埋点事件明细（便于排查问题与验证上报）
   */
  async listEvents(userId: string, query: AnalyticsEventsQueryDto) {
    const { start, end } = resolveDateRange(query.startDate, query.endDate);
    const { effectiveScope, coupleSpaceId } = await this.resolveScopeFilter(
      userId,
      query.scope,
    );

    const qb = this.applyCommonFilters(
      this.eventRepo.createQueryBuilder('e'),
      {
        userId,
        effectiveScope,
        coupleSpaceId,
        start,
        end,
        platform: query.platform,
      },
    );

    if (query.eventName) {
      qb.andWhere('e.event_name = :eventName', { eventName: query.eventName });
    }
    if (query.eventType) {
      qb.andWhere('e.event_type = :eventType', { eventType: query.eventType });
    }
    if (query.pageName) {
      qb.andWhere('e.page_name = :pageName', { pageName: query.pageName });
    }

    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;

    const [items, total] = await qb
      .orderBy('e.client_time', 'DESC')
      .addOrderBy('e.id', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return {
      scope: effectiveScope,
      total,
      limit,
      offset,
      items,
    };
  }

  /**
   * 每日凌晨 3 点清理超过保留天数的历史埋点数据，防止数据库表无限增长
   */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async cleanupExpiredEvents(): Promise<number> {
    const retentionDays = Math.max(
      7,
      Number(this.configService.get<string>('ANALYTICS_RETENTION_DAYS') || 180),
    );
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const result = await this.eventRepo
      .createQueryBuilder()
      .delete()
      .from(AnalyticsEventEntity)
      .where('server_time < :cutoff', { cutoff })
      .execute();

    const deleted = result.affected ?? 0;
    if (deleted > 0) {
      this.logger.log(
        `Cleaned up ${deleted} analytics events older than ${retentionDays} days`,
      );
    }
    return deleted;
  }
}
