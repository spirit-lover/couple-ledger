/**
 * 生成轻量级唯一 ID（不引入额外 uuid 依赖，兼容 Hermes、Node 与 Web）
 */
export function generateUniqueId(prefix: string): string {
  const ts = Date.now().toString(36);
  const randA = Math.random().toString(36).slice(2, 10);
  const randB = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${ts}_${randA}${randB}`.slice(0, 64);
}
