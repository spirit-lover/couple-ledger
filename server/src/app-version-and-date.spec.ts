import { ConfigService } from '@nestjs/config';
import { parseDateTimeInput } from './common/utils/date-time';
import {
  AppVersionService,
  compareSemver,
} from './modules/app-version/app-version.module';

describe('parseDateTimeInput (时区安全日期解析)', () => {
  it('带 Z 的标准 UTC ISO 字符串应原样精确解析', () => {
    const dt = parseDateTimeInput('2026-12-10T03:40:00.000Z');
    expect(dt.toISOString()).toBe('2026-12-10T03:40:00.000Z');
  });

  it('不带时区的本地字符串（如旧版客户端或微信/支付宝 CSV）应统一按北京时间 (+08:00) 解析', () => {
    const fromOldClient = parseDateTimeInput('2026-12-10T11:40:00');
    expect(fromOldClient.toISOString()).toBe('2026-12-10T03:40:00.000Z');

    const fromWechatCsv = parseDateTimeInput('2026-12-10 11:40:00');
    expect(fromWechatCsv.toISOString()).toBe('2026-12-10T03:40:00.000Z');

    const fromSlashCsv = parseDateTimeInput('2026/4/1 09:05:00');
    expect(fromSlashCsv.toISOString()).toBe('2026-04-01T01:05:00.000Z');
  });
});

describe('AppVersionService (应用版本更新检查)', () => {
  const createService = (env: Record<string, string>) => {
    const config = new ConfigService(env);
    return new AppVersionService(config);
  };

  it('compareSemver 应正确比较语义化版本', () => {
    expect(compareSemver('1.10.0', '1.2.0')).toBe(1);
    expect(compareSemver('v1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.0', '1.0.1')).toBe(-1);
  });

  it('当前版本低于最新版本且不低于最低版本时，应返回可选更新', () => {
    const svc = createService({
      APP_LATEST_VERSION: '1.2.0',
      APP_MIN_SUPPORTED_VERSION: '1.0.0',
      APP_ANDROID_DOWNLOAD_URL: 'https://example.com/app.apk',
      APP_IOS_DOWNLOAD_URL: 'https://example.com/ios',
      APP_RELEASE_NOTES: '1. 新增版本更新\\n2. 修复时间偏移',
      APP_RELEASE_DATE: '2026-12-10',
    });

    const androidRes = svc.checkVersion({
      platform: 'android',
      currentVersion: '1.1.0',
    });
    expect(androidRes.hasUpdate).toBe(true);
    expect(androidRes.forceUpdate).toBe(false);
    expect(androidRes.downloadUrl).toBe('https://example.com/app.apk');
    expect(androidRes.releaseNotes).toBe('1. 新增版本更新\n2. 修复时间偏移');

    const iosRes = svc.checkVersion({
      platform: 'ios',
      currentVersion: '1.1.0',
    });
    expect(iosRes.downloadUrl).toBe('https://example.com/ios');
  });

  it('当前版本低于最低支持版本时，应返回强制更新', () => {
    const svc = createService({
      APP_LATEST_VERSION: '2.0.0',
      APP_MIN_SUPPORTED_VERSION: '1.5.0',
    });
    const res = svc.checkVersion({
      platform: 'android',
      currentVersion: '1.0.0',
    });
    expect(res.hasUpdate).toBe(true);
    expect(res.forceUpdate).toBe(true);
  });

  it('当前版本已是最新时，hasUpdate 与 forceUpdate 均为 false', () => {
    const svc = createService({
      APP_LATEST_VERSION: '1.2.0',
      APP_MIN_SUPPORTED_VERSION: '1.0.0',
    });
    const res = svc.checkVersion({
      platform: 'android',
      currentVersion: '1.2.0',
    });
    expect(res.hasUpdate).toBe(false);
    expect(res.forceUpdate).toBe(false);
  });
});
