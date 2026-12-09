# 双人记账（Couple Ledger）0 元公网部署指南（TiDB Cloud + Render）

本指南采用 **方案 1：TiDB Cloud Serverless（永久免费 5GB MySQL）+ Render Free（免费公网 HTTPS 后端）**，完全 **0 元、无需绑卡、无需备案、无需自己电脑开机**，即可供两台手机在公网 4G/5G/Wi-Fi 环境下随时随地实时同步记账。

---

## 一、整体架构

1. **TiDB Cloud Serverless（新加坡节点）**：永久免费 5GB 存储 + 每月 50M RU，100% 兼容 MySQL 8.0，强制 TLS 加密连接；
2. **Render Free（新加坡节点）**：关联 GitHub 仓库并通过 `render.yaml` 自动构建 `server/Dockerfile`，分配免费公网 HTTPS 域名（`https://couple-ledger-server.onrender.com`），且自动生成高强度随机 `JWT_SECRET` 与 `JWT_REFRESH_SECRET`；
3. **可选免费保活**：通过 `cron-job.org` 或 `UptimeRobot` 每 14 分钟请求一次 `/api/health`，避免 Render 免费版闲置 15 分钟休眠。

---

## 二、步骤 1：在 TiDB Cloud 创建免费 MySQL 数据库

1. 打开 [TiDB Cloud](https://tidbcloud.com/) 并使用 GitHub 账号登录（免信用卡）。
2. 点击 **Create Cluster**：
   - 套餐选择 **Starter（原 Serverless，Free Forever）**；
   - 云厂商与区域选择 **AWS - Singapore（ap-southeast-1）**（与 Render 新加坡节点同区，延迟极低）；
   - 集群名称填 `couple-ledger`，点击 **Create**（约 30 秒就绪）。
3. 集群创建完成后，点击右上角 **Connect**：
   - 点击 **Generate Password** 生成并**立即复制保存**密码；
   - 记录页面给出的连接信息：
     - `Host`（形如 `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`）
     - `Port`（`4000`）
     - `User`（形如 `xxxx.root`）
     - `Password`（刚才生成的密码）
4. **创建业务库 `couple_ledger`**：
   - 在集群左侧菜单进入 **SQL Editor**，执行：
     ```sql
     CREATE DATABASE IF NOT EXISTS `couple_ledger`
       DEFAULT CHARACTER SET utf8mb4
       DEFAULT COLLATE utf8mb4_unicode_ci;
     ```
   - 建库完成后即可关闭（全部业务表会在后端首次启动时由 TypeORM 自动同步创建）。

---

## 三、步骤 2：在 Render 一键部署后端

1. 打开 [Render](https://dashboard.render.com/) 并使用 GitHub 账号登录（免信用卡）。
2. 点击右上角 **New +** -> 选择 **Blueprint**（或选择 **Web Service** 手动指定 Docker）：
   - 授权并选择你的 GitHub 仓库 `couple-ledger`；
   - Render 会自动识别根目录的 `render.yaml`（已预设 `region: singapore`、`plan: free`、`DB_SSL=true`、`JWT_SECRET` 自动随机生成等）。
3. 在弹出的环境变量表单中，只需填入步骤 1 获取的 **3 个 TiDB Cloud 凭据**：
   - `DB_HOST`：`gateway01.ap-southeast-1.prod.aws.tidbcloud.com`（以你控制台为准）
   - `DB_USERNAME`：`xxxx.root`
   - `DB_PASSWORD`：你生成的 TiDB 密码
4. 点击 **Apply / Deploy**，等待 2~3 分钟 Docker 构建并启动完成。

---

## 四、步骤 3：公网连通性验证与双人接入

### 1. 验证后端健康接口
部署成功后，在浏览器访问 Render 分配的域名 + `/api/health`：
```text
https://<你的render服务名>.onrender.com/api/health
```
返回如下 JSON 即表示后端与公网 HTTPS 全部就绪：
```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "status": "up",
    "service": "couple-ledger-server",
    "timestamp": "..."
  }
}
```

### 2. 双人手机端接入（二选一）
- **方式 1（已安装 App，直接配置）**：
  打开 App -> 登录页右上角点击 **「⚙️ 服务器设置」** -> 填入：
  ```text
  https://<你的render服务名>.onrender.com/api
  ```
  保存后，两人分别注册账号并通过 6 位邀请码或扫码绑定情侣空间即可。
- **方式 2（重新打包预置公网地址）**：
  在 GitHub 仓库 -> **Actions** -> **`Build Mobile APK & Unsigned IPA`** -> 点击 **Run workflow**，在 `api_base_url` 中填入 `https://<你的render服务名>.onrender.com/api`。

---

## 五、可选步骤：免费防休眠保活

Render Free 实例在无请求 15 分钟后会休眠（虽然移动端已将超时放宽至 50 秒可自动等其唤醒，但配置保活可实现秒开且保证每小时周期自动记账正常触发）：

1. 注册免费定时监控服务（如 [cron-job.org](https://cron-job.org/) 或 [UptimeRobot](https://uptimerobot.com/)）；
2. 新建一个 HTTP GET 任务：
   - URL：`https://<你的render服务名>.onrender.com/api/health`
   - 频率：每 `14` 分钟一次
3. 保存启用即可。
