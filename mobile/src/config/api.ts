/**
 * 项目固定后端 API 地址配置：
 * - 统一读取构建期环境变量 EXPO_PUBLIC_API_BASE_URL（配置于 mobile/.env 或 CI 构建参数）
 */
export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL?.trim() || ''
).replace(/\/+$/, '');
