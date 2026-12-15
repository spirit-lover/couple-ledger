import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  AnalyticsEventType,
  AnalyticsPlatform,
} from '../../../entities/analytics-event.entity';

const EVENT_TYPES: AnalyticsEventType[] = [
  'lifecycle',
  'page',
  'action',
  'error',
];
const PLATFORMS: AnalyticsPlatform[] = ['android', 'ios', 'web'];

export class AnalyticsEventItemDto {
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  eventId: string;

  @IsString()
  @MinLength(2)
  @MaxLength(64)
  eventName: string;

  @IsIn(EVENT_TYPES)
  eventType: AnalyticsEventType;

  @IsString()
  @MinLength(4)
  @MaxLength(64)
  anonymousId: string;

  @IsString()
  @MinLength(4)
  @MaxLength(64)
  sessionId: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  pageName?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(86_400_000)
  durationMs?: number | null;

  @IsIn(PLATFORMS)
  platform: AnalyticsPlatform;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  appVersion: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  osVersion?: string | null;

  @IsOptional()
  @IsObject()
  properties?: Record<string, unknown> | null;

  @IsString()
  @MaxLength(64)
  clientTime: string;
}

export class BatchTrackEventsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AnalyticsEventItemDto)
  events: AnalyticsEventItemDto[];
}

export class AnalyticsSummaryQueryDto {
  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsIn(['mine', 'couple'])
  scope?: 'mine' | 'couple';

  @IsOptional()
  @IsIn(PLATFORMS)
  platform?: AnalyticsPlatform;
}

export class AnalyticsEventsQueryDto extends AnalyticsSummaryQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  eventName?: string;

  @IsOptional()
  @IsIn(EVENT_TYPES)
  eventType?: AnalyticsEventType;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  pageName?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
