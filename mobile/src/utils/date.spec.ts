import {
  buildLocalDateTimeIso,
  formatLocalDateStr,
  formatLocalDateTime,
  formatLocalTime,
} from './date';

describe('date utils (时区安全本地日期时间工具)', () => {
  it('buildLocalDateTimeIso 应输出带 Z 的标准 UTC ISO 字符串且往返保持原本地时分秒', () => {
    const refTime = new Date(2026, 11, 10, 11, 40, 25);
    const iso = buildLocalDateTimeIso('2026-12-09', refTime);

    expect(iso.endsWith('Z')).toBe(true);
    const parsed = new Date(iso);
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(11);
    expect(parsed.getDate()).toBe(9);
    expect(parsed.getHours()).toBe(11);
    expect(parsed.getMinutes()).toBe(40);
    expect(parsed.getSeconds()).toBe(25);
  });

  it('formatLocalDateStr 与 formatLocalTime / formatLocalDateTime 应按本地时区准确输出', () => {
    const dt = new Date(2026, 4, 8, 9, 5, 3);
    expect(formatLocalDateStr(dt)).toBe('2026-05-08');
    expect(formatLocalDateStr(dt, -1)).toBe('2026-05-07');
    expect(formatLocalTime(dt)).toBe('09:05');
    expect(formatLocalDateTime(dt)).toBe('2026-05-08 09:05:03');
  });
});
