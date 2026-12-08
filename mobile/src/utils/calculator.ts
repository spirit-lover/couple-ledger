/**
 * 安全计算极速记账数字键盘的加减算术表达式（如 "15.5+22-3.2" -> 34.3）。
 * 仅允许数字、小数点与 + / - 运算符，按整数分运算以消除 JS 浮点误差。
 */
export function evaluateCalculatorExpression(expr: string): number {
  const cleaned = expr.replace(/\s+/g, '').replace(/[+-]+$/, '');
  if (!cleaned) {
    return 0;
  }
  if (!/^[+-]?\d+(\.\d+)?([+-]\d+(\.\d+)?)*$/.test(cleaned)) {
    const fallback = Number(cleaned);
    return Number.isFinite(fallback) ? Math.max(0, Number(fallback.toFixed(2))) : 0;
  }

  const tokens = cleaned.match(/[+-]?\d+(\.\d+)?/g) || [];
  let totalCents = 0;
  for (const token of tokens) {
    totalCents += Math.round(Number(token) * 100);
  }
  return Math.max(0, Number((totalCents / 100).toFixed(2)));
}

/**
 * 判断表达式中是否包含尚未求值的中间加减运算符（用于决定键盘右下角显示 "=" 还是 "保存"）
 */
export function hasPendingOperator(expr: string): boolean {
  const trimmed = expr.replace(/^[+-]/, '');
  return /[+-]/.test(trimmed);
}

/**
 * 处理记账运算键盘按键输入，限制单个数字最多两位小数，防止连续重复运算符
 */
export function appendCalculatorKey(current: string, key: string): string {
  if (key === 'CLEAR') {
    return '0';
  }
  if (key === 'BACKSPACE') {
    if (current.length <= 1) {
      return '0';
    }
    return current.slice(0, -1);
  }
  if (key === '=') {
    return String(evaluateCalculatorExpression(current));
  }

  if (key === '+' || key === '-') {
    if (current === '0') {
      return current;
    }
    if (/[+-]$/.test(current)) {
      return `${current.slice(0, -1)}${key}`;
    }
    return `${current}${key}`;
  }

  const segments = current.split(/[+-]/);
  const lastSegment = segments[segments.length - 1] || '';

  if (key === '.') {
    if (/[+-]$/.test(current)) {
      return `${current}0.`;
    }
    if (lastSegment.includes('.')) {
      return current;
    }
    return `${current}.`;
  }

  // 数字键 0-9
  if (current === '0') {
    return key;
  }
  const dotIndex = lastSegment.indexOf('.');
  if (dotIndex !== -1 && lastSegment.length - dotIndex - 1 >= 2) {
    // 已达两位小数上限，忽略多余小数位
    return current;
  }
  if (lastSegment === '0' && !/[+-]$/.test(current)) {
    return `${current.slice(0, -1)}${key}`;
  }
  return `${current}${key}`;
}

/**
 * 格式化金额展示（严格区分合法的 0 与空值，保留两位小数）
 */
export function formatMoney(amount: number | null | undefined, prefix = '¥'): string {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return `${prefix}0.00`;
  }
  const num = Number(amount);
  const sign = num < 0 ? '-' : '';
  return `${sign}${prefix}${Math.abs(num).toFixed(2)}`;
}

/**
 * 获取当前本地年月字符串（YYYY-MM）
 */
export function getCurrentYearMonth(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * 在 YYYY-MM 月份基础上前后偏移 deltaMonths 个月
 */
export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const dt = new Date(y, m - 1 + deltaMonths, 1);
  return getCurrentYearMonth(dt);
}

/**
 * 将 ISO 日期或 YYYY-MM-DD 格式化为友好的分组标题（如 "12月08日 今天 周二"）
 */
export function formatDayHeader(dateStr: string): string {
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) {
    return dateStr;
  }
  const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const suffix = dateStr === todayKey ? ' 今天' : '';
  return `${m}月${d}日${suffix} ${weekNames[dt.getDay()]}`;
}
