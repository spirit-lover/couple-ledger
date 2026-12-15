import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type AnalyticsEventType = 'lifecycle' | 'page' | 'action' | 'error';
export type AnalyticsPlatform = 'android' | 'ios' | 'web';
export type AnalyticsPropertyValue = string | number | boolean | null;
export type AnalyticsProperties = Record<string, AnalyticsPropertyValue>;

/**
 * 埋点事件实体：存储移动端/Web 端上报的生命周期、页面浏览、停留时长与核心业务行为事件
 * - eventId 唯一索引配合 INSERT IGNORE 实现客户端重试幂等去重
 * - properties 仅保存脱敏后的结构化属性（禁止保存密码、Token、账单明文备注等敏感信息）
 */
@Entity('analytics_events')
@Index('UQ_analytics_event_id', ['eventId'], { unique: true })
@Index('IDX_analytics_event_name_time', ['eventName', 'clientTime'])
@Index('IDX_analytics_user_time', ['userId', 'clientTime'])
@Index('IDX_analytics_couple_time', ['coupleSpaceId', 'clientTime'])
@Index('IDX_analytics_page_time', ['pageName', 'clientTime'])
@Index('IDX_analytics_server_time', ['serverTime'])
export class AnalyticsEventEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ name: 'event_id', type: 'varchar', length: 64 })
  eventId: string;

  @Column({ name: 'event_name', type: 'varchar', length: 64 })
  eventName: string;

  @Column({ name: 'event_type', type: 'varchar', length: 24 })
  eventType: AnalyticsEventType;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true, nullable: true })
  userId: string | null;

  @Column({
    name: 'couple_space_id',
    type: 'bigint',
    unsigned: true,
    nullable: true,
  })
  coupleSpaceId: string | null;

  @Column({ name: 'anonymous_id', type: 'varchar', length: 64 })
  anonymousId: string;

  @Column({ name: 'session_id', type: 'varchar', length: 64 })
  sessionId: string;

  @Column({ name: 'page_name', type: 'varchar', length: 64, nullable: true })
  pageName: string | null;

  @Column({ name: 'duration_ms', type: 'int', unsigned: true, nullable: true })
  durationMs: number | null;

  @Column({ type: 'varchar', length: 16 })
  platform: AnalyticsPlatform;

  @Column({ name: 'app_version', type: 'varchar', length: 32 })
  appVersion: string;

  @Column({ name: 'os_version', type: 'varchar', length: 64, nullable: true })
  osVersion: string | null;

  @Column({ type: 'simple-json', nullable: true })
  properties: AnalyticsProperties | null;

  @Column({ name: 'client_time', type: 'datetime' })
  clientTime: Date;

  @CreateDateColumn({ name: 'server_time' })
  serverTime: Date;
}
