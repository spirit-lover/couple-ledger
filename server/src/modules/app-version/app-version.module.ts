import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Public } from '../../common/decorators/public.decorator';

export type AppPlatform = 'android' | 'ios' | 'web';

export interface AppVersionCheckResult {
  platform: AppPlatform;
  currentVersion: string;
  latestVersion: string;
  minSupportedVersion: string;
  hasUpdate: boolean;
  forceUpdate: boolean;
  downloadUrl: string;
  releaseNotes: string;
  releaseDate: string | null;
}

const DEFAULT_RELEASE_PAGE_URL =
  'https://github.com/spirit-lover/couple-ledger/releases/latest';

/**
 * 比较两个语义化版本号（兼容 v 前缀及缺失修订号，如 "v1.10.0" > "1.2.0"）
 * @returns 1 表示 a > b，-1 表示 a < b，0 表示相等
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const parse = (ver: string) =>
    (ver || '0.0.0')
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((seg) => {
        const num = Number.parseInt(seg, 10);
        return Number.isFinite(num) && num >= 0 ? num : 0;
      });

  const partsA = parse(a);
  const partsB = parse(b);
  const maxLen = Math.max(partsA.length, partsB.length, 3);

  for (let i = 0; i < maxLen; i++) {
    const numA = partsA[i] ?? 0;
    const numB = partsB[i] ?? 0;
    if (numA > numB) return 1;
    if (numA < numB) return -1;
  }
  return 0;
}

/**
 * 应用版本检查服务：
 * 基于环境变量驱动最新版本、最低强制版本、更新日志及分平台下载地址，
 * 无需重新部署代码即可在云端控制台动态发布更新通知。
 */
@Injectable()
export class AppVersionService {
  constructor(private readonly config: ConfigService) {}

  /**
   * 校验客户端版本并返回更新元信息
   */
  checkVersion(params: {
    platform?: string;
    currentVersion?: string;
  }): AppVersionCheckResult {
    const rawPlatform = (params.platform || 'android').toLowerCase();
    const platform: AppPlatform =
      rawPlatform === 'ios'
        ? 'ios'
        : rawPlatform === 'web'
          ? 'web'
          : 'android';

    const currentVersion = (params.currentVersion || '1.0.0')
      .trim()
      .replace(/^v/i, '');
    const latestVersion = (
      this.config.get<string>('APP_LATEST_VERSION') || '1.0.0'
    )
      .trim()
      .replace(/^v/i, '');
    const minSupportedVersion = (
      this.config.get<string>('APP_MIN_SUPPORTED_VERSION') || '1.0.0'
    )
      .trim()
      .replace(/^v/i, '');

    const androidUrl =
      this.config.get<string>('APP_ANDROID_DOWNLOAD_URL')?.trim() ||
      DEFAULT_RELEASE_PAGE_URL;
    const iosUrl =
      this.config.get<string>('APP_IOS_DOWNLOAD_URL')?.trim() ||
      DEFAULT_RELEASE_PAGE_URL;
    const downloadUrl = platform === 'ios' ? iosUrl : androidUrl;

    const rawNotes =
      this.config.get<string>('APP_RELEASE_NOTES')?.trim() ||
      '优化记账体验与已知问题修复，建议更新至最新版本。';
    // 环境变量中的字面量 "\n" 还原为真实换行符，方便多条更新日志分行展示
    const releaseNotes = rawNotes.replace(/\\n/g, '\n');
    const releaseDate =
      this.config.get<string>('APP_RELEASE_DATE')?.trim() || null;

    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
    const forceUpdate =
      hasUpdate && compareSemver(minSupportedVersion, currentVersion) > 0;

    return {
      platform,
      currentVersion,
      latestVersion,
      minSupportedVersion,
      hasUpdate,
      forceUpdate,
      downloadUrl,
      releaseNotes,
      releaseDate,
    };
  }
}

@Controller('app')
export class AppVersionController {
  constructor(private readonly appVersionService: AppVersionService) {}

  /**
   * 公开版本检查接口（未登录状态亦可访问），供客户端启动静默检测及设置页手动检查
   */
  @Public()
  @Get('version')
  check(
    @Query('platform') platform?: string,
    @Query('currentVersion') currentVersion?: string,
  ) {
    return this.appVersionService.checkVersion({ platform, currentVersion });
  }
}

@Module({
  controllers: [AppVersionController],
  providers: [AppVersionService],
  exports: [AppVersionService],
})
export class AppVersionModule {}
