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
 * - 若未指定 timeSource 且目标日期不是本地「今天」（跨天补记），默认固定为本地 12:00:00，
 *   避免把今天的当前时分秒拼到历史日期上，同时也避免 UTC 边界跨日。
 * - 彻底避免发送无时区后缀字符串导致云端 UTC 服务器误判为 UTC+0 而产生 +8 小时偏移。
 */
export function buildLocalDateTimeIso(
  dateStr: string,
  timeSource?: Date,
): string {
  const now = new Date();
  const safeTimeSource =
    timeSource && !Number.isNaN(timeSource.getTime()) ? timeSource : now;
  const trimmed = (dateStr || '').trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return safeTimeSource.toISOString();
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  // 未显式传入参考时刻且所选日期非今天（跨天补记）时，使用本地正午 12:00:00，避免带入今天此刻的时分秒
  const isBackdatedWithoutExplicitTime =
    !timeSource && trimmed !== formatLocalDateStr(now, 0);
  const hours = isBackdatedWithoutExplicitTime ? 12 : safeTimeSource.getHours();
  const minutes = isBackdatedWithoutExplicitTime
    ? 0
    : safeTimeSource.getMinutes();
  const seconds = isBackdatedWithoutExplicitTime
    ? 0
    : safeTimeSource.getSeconds();

  const localDate = new Date(year, month - 1, day, hours, minutes, seconds, 0);
  if (Number.isNaN(localDate.getTime())) {
    return safeTimeSource.toISOString();
  }
  return localDate.toISOString();
}

/**
 * 判断账单是否为「跨天补记」（账单发生日期与实际创建日期不在同一本地自然日）
 */
export function isBackdatedTransaction(
  occurredAt: Date | string,
  createdAt?: Date | string | null,
): boolean {
  if (!createdAt) {
    return false;
  }
  const occ = occurredAt instanceof Date ? occurredAt : new Date(occurredAt);
  const crt = createdAt instanceof Date ? createdAt : new Date(createdAt);
  if (Number.isNaN(occ.getTime()) || Number.isNaN(crt.getTime())) {
    return false;
  }
  return formatLocalDateStr(occ) !== formatLocalDateStr(crt);
}

/**
 * 格式化账单列表卡片的时间标签：
 * - 当天记录的账单显示 HH:mm；
 * - 跨天补记的账单显示「补记」，避免在历史日期分组下展示今天的记账时分造成误解。
 */
export function formatTransactionTimeLabel(
  occurredAt: Date | string,
  createdAt?: Date | string | null,
): string {
  if (isBackdatedTransaction(occurredAt, createdAt)) {
    return '补记';
  }
  return formatLocalTime(occurredAt);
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
