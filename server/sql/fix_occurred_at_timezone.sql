-- ============================================================================
-- 历史账单 occurred_at 时区偏移（+8 小时）安全修复脚本
-- 适用环境：TiDB Cloud Serverless / MySQL 8.0（数据库与云端容器均为 UTC 时区）
--
-- 问题根因：
--   v1.2.0 之前的旧版客户端提交了不带时区后缀的北京本地时间字符串（如 "2026-12-11T18:38:00"），
--   Render UTC 容器将其误解析为 UTC+0 写入 transactions.occurred_at，
--   而 created_at 写入的是正确 UTC 时间（如 "2026-12-11 10:38:00"）。
--   结果手机端（UTC+8）展示时再次 +8 小时，导致周五 18:38 的账显示为周六 02:38。
--
-- 使用方式：
--   1. 先单独执行【第 1 步】预览待修复记录，核对修复前/修复后的北京时间；
--   2. 确认无误后再执行【第 2 步】UPDATE（自带幂等条件，重复执行不会二次减 8 小时）；
--   3. 最后执行【第 3 步】核查修复结果及是否存在旧版跨天补记的漏网记录。
-- ============================================================================

-- 【第 1 步：只读预览】查找 occurred_at 比 created_at 精准快 +8 小时（±10 分钟）的受影响账单
SELECT
  id,
  user_id,
  type,
  amount,
  note,
  external_source,
  DATE_ADD(occurred_at, INTERVAL 8 HOUR) AS before_fix_bj_time,
  occurred_at AS after_fix_bj_time,
  DATE_ADD(created_at, INTERVAL 8 HOUR) AS actual_created_bj_time,
  TIMESTAMPDIFF(SECOND, created_at, occurred_at) AS diff_seconds
FROM transactions
WHERE external_source IS NULL
  AND TIMESTAMPDIFF(SECOND, created_at, occurred_at) BETWEEN 28200 AND 29400
ORDER BY id DESC;

-- 【第 2 步：安全幂等修复】将上述受影响账单的 occurred_at 回拨 8 小时
-- 说明：执行后 diff_seconds 会从约 28800 变为约 0，再次执行不会匹配，具备天然幂等性
UPDATE transactions
SET occurred_at = DATE_SUB(occurred_at, INTERVAL 8 HOUR)
WHERE external_source IS NULL
  AND TIMESTAMPDIFF(SECOND, created_at, occurred_at) BETWEEN 28200 AND 29400;

-- 【第 3 步：核查结果】查看最近 30 条账单修复后的北京时间展示效果
SELECT
  id,
  user_id,
  type,
  amount,
  note,
  DATE_ADD(occurred_at, INTERVAL 8 HOUR) AS occurred_bj_time,
  DATE_ADD(created_at, INTERVAL 8 HOUR) AS created_bj_time,
  TIMESTAMPDIFF(SECOND, created_at, occurred_at) AS diff_seconds
FROM transactions
ORDER BY occurred_at DESC, id DESC
LIMIT 30;

-- 【可选补充排查】若修复版上线前还存在「跨天补记」的旧记录（occurred_at < created_at 但也偏快了 8 小时），
-- 可通过下方查询人工核对；确认具体 ID 后按 id IN (...) 单独执行 DATE_SUB(occurred_at, INTERVAL 8 HOUR)。
-- SELECT
--   id,
--   amount,
--   note,
--   DATE_ADD(occurred_at, INTERVAL 8 HOUR) AS current_bj_time,
--   DATE_ADD(created_at, INTERVAL 8 HOUR) AS created_bj_time
-- FROM transactions
-- WHERE external_source IS NULL
--   AND created_at < '2026-12-13 00:00:00'
--   AND TIMESTAMPDIFF(SECOND, created_at, occurred_at) < -3600
-- ORDER BY id DESC;
