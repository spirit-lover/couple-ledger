import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AnalyticsController } from './modules/analytics/analytics.controller';
import { AnalyticsService } from './modules/analytics/analytics.service';

describe('AnalyticsService & AnalyticsController', () => {
  function createMocks() {
    const insertBuilder = {
      insert: jest.fn().mockReturnThis(),
      into: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      orIgnore: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ raw: { affectedRows: 2 } }),
    };

    const deleteBuilder = {
      delete: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 12 }),
    };

    const selectBuilder = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      addGroupBy: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue({
        totalEvents: '15',
        pageViews: '6',
        actionEvents: '7',
        uniqueSessions: '2',
        activeDays: '2',
      }),
      getRawMany: jest.fn().mockResolvedValue([]),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };

    const eventRepo = {
      createQueryBuilder: jest.fn((alias?: string) => {
        if (alias) return selectBuilder;
        return insertBuilder;
      }),
    };

    const userRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: '101',
        coupleSpaceId: '88',
      }),
    };

    const configService = {
      get: jest.fn((key: string) =>
        key === 'ANALYTICS_RETENTION_DAYS' ? '90' : undefined,
      ),
    } as unknown as ConfigService;

    const jwtService = {
      verifyAsync: jest.fn(),
    } as unknown as JwtService;

    const service = new AnalyticsService(
      eventRepo as any,
      userRepo as any,
      configService,
    );
    const controller = new AnalyticsController(
      service,
      jwtService,
      userRepo as any,
    );

    return {
      service,
      controller,
      eventRepo,
      userRepo,
      insertBuilder,
      deleteBuilder,
      selectBuilder,
      jwtService,
    };
  }

  it('ingestBatch 应支持幂等去重并过滤敏感属性字段', async () => {
    const { service, insertBuilder } = createMocks();
    insertBuilder.execute.mockResolvedValueOnce({ raw: { affectedRows: 1 } });

    const res = await service.ingestBatch(
      {
        events: [
          {
            eventId: 'evt_12345678',
            eventName: 'transaction_create',
            eventType: 'action',
            anonymousId: 'anon_001',
            sessionId: 'sess_001',
            pageName: 'RecordModal',
            platform: 'android',
            appVersion: '1.0.0',
            properties: {
              type: 'EXPENSE',
              needAa: true,
              password: 'should_be_stripped',
              note: 'secret_note',
              amount: 999,
            },
            clientTime: '2026-12-15T10:00:00.000Z',
          },
          {
            eventId: 'evt_12345678',
            eventName: 'transaction_create',
            eventType: 'action',
            anonymousId: 'anon_001',
            sessionId: 'sess_001',
            platform: 'android',
            appVersion: '1.0.0',
            clientTime: '2026-12-15T10:00:00.000Z',
          },
        ],
      },
      { userId: '101', coupleSpaceId: '88' },
    );

    expect(res).toEqual({ accepted: 1, ignored: 1, total: 2 });
    expect(insertBuilder.orIgnore).toHaveBeenCalledTimes(1);

    const insertedRows = insertBuilder.values.mock.calls[0][0];
    expect(insertedRows[0].userId).toBe('101');
    expect(insertedRows[0].coupleSpaceId).toBe('88');
    expect(insertedRows[0].properties).toEqual({
      type: 'EXPENSE',
      needAa: true,
    });
  });

  it('trackBatch 携带有效 JWT 时自动关联用户，无效或缺失 JWT 时降级匿名不抛 401', async () => {
    const { controller, jwtService, insertBuilder } = createMocks();
    const dto = {
      events: [
        {
          eventId: 'evt_abcdef12',
          eventName: 'app_launch',
          eventType: 'lifecycle' as const,
          anonymousId: 'anon_002',
          sessionId: 'sess_002',
          platform: 'ios' as const,
          appVersion: '1.0.0',
          clientTime: '2026-12-15T10:00:00.000Z',
        },
      ],
    };

    // 有效 Token
    (jwtService.verifyAsync as jest.Mock).mockResolvedValueOnce({ sub: '101' });
    insertBuilder.execute.mockResolvedValueOnce({ raw: { affectedRows: 1 } });
    await controller.trackBatch(dto, 'Bearer valid_token');
    expect(insertBuilder.values.mock.calls[0][0][0].userId).toBe('101');
    expect(insertBuilder.values.mock.calls[0][0][0].coupleSpaceId).toBe('88');

    // 过期/无效 Token：静默降级为匿名入库
    (jwtService.verifyAsync as jest.Mock).mockRejectedValueOnce(
      new Error('jwt expired'),
    );
    insertBuilder.execute.mockResolvedValueOnce({ raw: { affectedRows: 1 } });
    await controller.trackBatch(dto, 'Bearer expired_token');
    expect(insertBuilder.values.mock.calls[1][0][0].userId).toBeNull();
    expect(insertBuilder.values.mock.calls[1][0][0].coupleSpaceId).toBeNull();
  });

  it('getSummary 应正确返回聚合指标并遵循 couple 视角解析', async () => {
    const { service, selectBuilder } = createMocks();
    selectBuilder.getRawMany
      .mockResolvedValueOnce([
        { eventName: 'transaction_create', eventType: 'action', count: '5' },
      ])
      .mockResolvedValueOnce([
        { pageName: 'Home', views: '4', avgDurationMs: '12500.4' },
      ])
      .mockResolvedValueOnce([
        {
          date: '2026-12-15',
          totalEvents: '15',
          pageViews: '6',
          actionEvents: '7',
        },
      ]);

    const summary = await service.getSummary('101', {
      scope: 'couple',
      startDate: '2026-12-01',
      endDate: '2026-12-15',
    });

    expect(summary.scope).toBe('couple');
    expect(summary.overview).toEqual({
      totalEvents: 15,
      pageViews: 6,
      actionEvents: 7,
      uniqueSessions: 2,
      activeDays: 2,
    });
    expect(summary.byEvent).toEqual([
      { eventName: 'transaction_create', eventType: 'action', count: 5 },
    ]);
    expect(summary.byPage).toEqual([
      { pageName: 'Home', views: 4, avgDurationMs: 12500 },
    ]);
    expect(summary.dailyTrend).toEqual([
      {
        date: '2026-12-15',
        totalEvents: 15,
        pageViews: 6,
        actionEvents: 7,
      },
    ]);
  });

  it('cleanupExpiredEvents 应按保留天数执行删除', async () => {
    const { service, eventRepo, deleteBuilder } = createMocks();
    eventRepo.createQueryBuilder.mockReturnValueOnce(deleteBuilder as any);

    const deleted = await service.cleanupExpiredEvents();
    expect(deleted).toBe(12);
    expect(deleteBuilder.delete).toHaveBeenCalledTimes(1);
    expect(deleteBuilder.where).toHaveBeenCalledWith(
      'server_time < :cutoff',
      expect.objectContaining({ cutoff: expect.any(Date) }),
    );
  });
});
