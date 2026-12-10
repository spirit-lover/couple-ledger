/**
 * 统一解析客户端或第三方账单（微信/支付宝 CSV）传入的日期时间字符串：
 * - 若已包含明确时区偏移（如结尾 Z、+08:00、-0500），直接按标准 ISO 解析；
 * - 若为不带时区的日期时间字符串（如 "2026-04-01 11:40:00"、"2026/04/01 11:40:00" 或旧版客户端传来的 "2026-12-10T11:40:00"），
 *   统一按北京时间（UTC+08:00）解析，避免云端 UTC 容器将其误判为 UTC+0 导致前端展示 +8 小时偏移。
 */
export function parseDateTimeInput(raw: string): Date {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return new Date(NaN);
  }

  // 已携带时区标识（Z / z / +HH:mm / -HH:mm / +HHmm / -HHmm）直接交给原生 Date 解析
  if (/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed)) {
    return new Date(trimmed);
  }

  // 兼容 YYYY-MM-DD HH:mm(:ss)?、YYYY/MM/DD HH:mm(:ss)? 与 YYYY-MM-DDTHH:mm(:ss)?(.sss)?
  const normalized = trimmed.replace(/\//g, '-').replace(' ', 'T');
  const match = normalized.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T(\d{1,2}):(\d{1,2})(?::(\d{1,2})(\.\d{1,3})?)?)?$/,
  );
  if (match) {
    const [, y, m, d, hh = '00', mm = '00', ss = '00', ms = ''] = match;
    const isoWithTz = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:${ss.padStart(2, '0')}${ms}+08:00`;
    return new Date(isoWithTz);
  }

  return new Date(trimmed);
}
