import {
  buildLocalDateTimeIso,
  formatLocalDateStr,
  formatLocalDateTime,
  formatLocalTime,
  formatTransactionTimeLabel,
  isBackdatedTransaction,
} from './date';

describe('date utils (时区安全本地日期时间工具)', () => {
  it('buildLocalDateTimeIso 传入显式参考时刻时应输出带 Z 的标准 UTC ISO 且保持原本地时分秒', () => {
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

  it('buildLocalDateTimeIso 跨天补记且未传参考时刻时应固定为本地 12:00:00，避免带入今天此刻时分', () => {
    const yesterday = formatLocalDateStr(new Date(), -1);
    const iso = buildLocalDateTimeIso(yesterday);

    expect(iso.endsWith('Z')).toBe(true);
    const parsed = new Date(iso);
    expect(formatLocalDateStr(parsed)).toBe(yesterday);
    expect(parsed.getHours()).toBe(12);
    expect(parsed.getMinutes()).toBe(0);
    expect(parsed.getSeconds()).toBe(0);
  });

  it('formatLocalDateStr 与 formatLocalTime / formatLocalDateTime 应按本地时区准确输出', () => {
    const dt = new Date(2026, 4, 8, 9, 5, 3);
    expect(formatLocalDateStr(dt)).toBe('2026-05-08');
    expect(formatLocalDateStr(dt, -1)).toBe('2026-05-07');
    expect(formatLocalTime(dt)).toBe('09:05');
    expect(formatLocalDateTime(dt)).toBe('2026-05-08 09:05:03');
  });

  it('isBackdatedTransaction 与 formatTransactionTimeLabel 应区分当天记录与跨天补记', () => {
    const sameDayOccurred = new Date(2026, 11, 14, 18, 30, 0);
    const sameDayCreated = new Date(2026, 11, 14, 18, 30, 5);
    expect(isBackdatedTransaction(sameDayOccurred, sameDayCreated)).toBe(false);
    expect(formatTransactionTimeLabel(sameDayOccurred, sameDayCreated)).toBe(
      '18:30',
    );

    const backdatedOccurred = new Date(2026, 11, 14, 10, 48, 0);
    const backdatedCreated = new Date(2026, 11, 15, 10, 48, 12);
    expect(isBackdatedTransaction(backdatedOccurred, backdatedCreated)).toBe(
      true,
    );
    expect(
      formatTransactionTimeLabel(backdatedOccurred, backdatedCreated),
    ).toBe('补记');

    expect(isBackdatedTransaction(backdatedOccurred, null)).toBe(false);
    expect(formatTransactionTimeLabel(backdatedOccurred, null)).toBe('10:48');
  });
});
