/**
 * 将 Date 对象或 ISO 时间字符串按设备本地时区格式化为 YYYY-MM-DD。
 * 可选传入 offsetDays 计算相对偏移天数（如 -1 表示昨天）。
 */
export function formatLocalDateStr(
  input: Date | string = new Date(),
  offsetDays = 0,
): string {
  const base = input instanceof Date ? new Date(input.getTime()) : new Date(input);
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + offsetDays);
    return formatLocalDateStr(fallback, 0);
  }
  if (offsetDays !== 0) {
    base.setDate(base.getDate() + offsetDays);
  }
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 将本地日期字符串（YYYY-MM-DD）与参考时刻的本地时分秒组合为绝对 UTC ISO 字符串（带 Z 后缀）。
 * 彻底避免发送无时区后缀字符串导致云端 UTC 服务器误判为 UTC+0 而产生 +8 小时偏移。
 */
export function buildLocalDateTimeIso(
  dateStr: string,
  timeSource: Date = new Date(),
): string {
  const safeTimeSource = Number.isNaN(timeSource.getTime())
    ? new Date()
    : timeSource;
  const trimmed = (dateStr || '').trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return safeTimeSource.toISOString();
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const localDate = new Date(
    year,
    month - 1,
    day,
    safeTimeSource.getHours(),
    safeTimeSource.getMinutes(),
    safeTimeSource.getSeconds(),
    0,
  );
  if (Number.isNaN(localDate.getTime())) {
    return safeTimeSource.toISOString();
  }
  return localDate.toISOString();
}

/**
 * 将时间值按设备本地时区格式化为 HH:mm（用于账单列表行）
 */
export function formatLocalTime(input: Date | string): string {
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) {
    return '--:--';
  }
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * 将时间值按设备本地时区统一格式化为 YYYY-MM-DD HH:mm:ss（消除 Android/iOS toLocaleString 格式差异）
 */
export function formatLocalDateTime(input: Date | string): string {
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) {
    return '--';
  }
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  const ss = String(dt.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}
