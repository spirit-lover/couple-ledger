import appConfig from '../../app.json';

/**
 * 当前客户端应用版本号（以 mobile/app.json 为单一数据源，避免多处维护不一致）
 */
export const APP_VERSION: string = appConfig?.expo?.version || '1.0.0';

/**
 * 比较两个语义化版本号（兼容 v 前缀及多位数版本，如 1.10.0 > 1.2.0）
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
