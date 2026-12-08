import { ValueTransformer } from 'typeorm';

/**
 * 将以元为单位的金额安全转换为整数分，规避 JS IEEE 754 浮点累加精度误差
 */
export function toCents(amount: number | string | null | undefined): number {
  if (amount === null || amount === undefined || amount === '') {
    return 0;
  }
  const num = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Math.round(num * 100);
}

/**
 * 将整数分转换回保留两位小数的元数值，保留合法 0
 */
export function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

/**
 * TypeORM DECIMAL(12, 2) 双向转换器：入库转为两位小数字符串，出库转为精确数值并保留合法 0 与 null
 */
export const decimalTransformer: ValueTransformer = {
  to(value: number | string | null | undefined): string | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num)) {
      return '0.00';
    }
    return num.toFixed(2);
  },
  from(value: string | number | null | undefined): number | null {
    if (value === null || value === undefined) {
      return null;
    }
    const num = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
  },
};
