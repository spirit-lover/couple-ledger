import {
  appendCalculatorKey,
  evaluateCalculatorExpression,
  formatMoney,
  hasPendingOperator,
  shiftYearMonth,
} from './calculator';

describe('移动端记账键盘运算与格式化工具', () => {
  it('应当无浮点精度误差地计算连续加减算式', () => {
    expect(evaluateCalculatorExpression('15.1+0.2')).toBe(15.3);
    expect(evaluateCalculatorExpression('100-33.35+10')).toBe(76.65);
    expect(evaluateCalculatorExpression('25+')).toBe(25);
  });

  it('按键输入应当限制两位小数并正确替换末尾连续运算符', () => {
    let expr = '0';
    for (const k of ['1', '2', '.', '3', '4', '5', '+', '-', '8']) {
      expr = appendCalculatorKey(expr, k);
    }
    expect(expr).toBe('12.34-8');
    expect(hasPendingOperator(expr)).toBe(true);
    expr = appendCalculatorKey(expr, '=');
    expect(expr).toBe('4.34');
    expect(hasPendingOperator(expr)).toBe(false);
  });

  it('应当保留合法 0 并正确偏移跨年月份', () => {
    expect(formatMoney(0)).toBe('¥0.00');
    expect(formatMoney(-128.5)).toBe('-¥128.50');
    expect(shiftYearMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftYearMonth('2026-12', 1)).toBe('2027-01');
  });
});
