# 双人记账（Couple Ledger）ClawCloud 无服务器公网部署指南

本指南基于 **ClawCloud Run（方案 A：全托管一站式）** 编写，利用老 GitHub 账号每月赠送的 **\$5 免费额度**，无需购买云服务器、无需备案、无需自己电脑开机，即可获得 24 小时常驻不休眠的公网 HTTPS 后端，供两人手机随时随地同步记账。

---

## 一、整体架构

1. **GitHub Actions** 自动将 `server/` 打包为 Docker 镜像并推送到 `ghcr.io/<你的GitHub用户名>/couple-ledger-server:latest`；
2. **ClawCloud Database** 一键创建 MySQL 8.0 数据库（与后端同在新加坡内网直连，延迟 < 1ms）；
3. **ClawCloud App Launchpad** 拉取 GHCR 镜像运行 NestJS 后端，并自动分配公网 HTTPS 域名；
4. **双方手机 App** 在登录页右上角 **「⚙️ 服务器设置」** 填入该公网 HTTPS 地址即可使用。

---

## 二、步骤 1：推送代码并自动构建后端镜像

1. 将当前仓库推送到你的 GitHub 仓库（公开或私有仓库均可）。
2. 打开 GitHub 仓库页面 -> **Actions** -> 找到 **`Build & Push Server Image (GHCR)`**。
   - 若刚推送了 `server/` 变动到 `main`/`master` 分支，该工作流会自动运行；
   - 也可点击右侧 **`Run workflow`** 手动触发一次。
3. 等待约 1~2 分钟构建成功后，记下镜像地址（**全部小写**）：
   ```text
   ghcr.io/<你的github用户名小写>/couple-ledger-server:latest
   ```
4. **重要（私有仓库必做）**：
   - 进入 GitHub 个人主页 -> **Packages** -> 点击 `couple-ledger-server` -> **Package settings**；
   - 将镜像可见性改为 **Public**（仅公开编译后的后端代码镜像，不含任何数据库密码与账单数据，最省事）；
   - 若希望镜像保持 Private，需在 GitHub 生成一个带 `read:packages` 权限的 Personal Access Token，在下方 ClawCloud 拉取镜像时填入鉴权信息。

---

## 三、步骤 2：在 ClawCloud 创建 MySQL 8.0 数据库

1. 使用你的老 GitHub 账号登录 [ClawCloud Run](https://run.claw.cloud/)，区域建议选择 **Singapore（新加坡）**（国内直连延迟低）。
2. 进入控制台 **Database** -> 点击 **Create Database**：
   - **Type**：选择 `mysql`，版本选 `8.0`（或最新 `8.x`）；
   - **Name**：例如 `couple-ledger-db`；
   - **配置规格（控制成本在 \$5 额度内）**：选择最低可用配置（如 `0.2 CPU / 512 MB 内存` 或 `0.5 CPU / 512 MB`，磁盘 `1 GB` 或 `2 GB` 足够两人记账用很多年）；
   - **Replicas**：`1`（单节点即可）。
3. 点击 **Deploy**，等待状态变为 **Running**。
4. 点击进入该数据库详情页，记录 **内网连接信息（Internal）**：
   - `Host`（通常形如 `couple-ledger-db-mysql.ns-xxxx.svc`）
   - `Port`（通常为 `3306`）
   - `Username`（通常为 `root`）
   - `Password`（自动生成的密码）
5. **创建业务库 `couple_ledger`**：
   - 在数据库详情页点击 **Connect / Terminal**（内置终端），登录 MySQL 后执行：
     ```sql
     CREATE DATABASE IF NOT EXISTS `couple_ledger`
       DEFAULT CHARACTER SET utf8mb4
       DEFAULT COLLATE utf8mb4_unicode_ci;
     ```
   - 建库完成后即可关闭终端（全部业务表将在后端首次启动时由 TypeORM 自动创建）。

---

## 四、步骤 3：在 ClawCloud 部署 NestJS 后端

1. 先在本机 PowerShell 生成两组高强度随机 JWT 密钥（分别用于 `JWT_SECRET` 和 `JWT_REFRESH_SECRET`）：
   ```powershell
   node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(32).toString('hex')); console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
   ```
2. 返回 ClawCloud 控制台 -> 进入 **App Launchpad** -> 点击 **Create Application**：
   - **Application Name**：`couple-ledger-server`
   - **Image Name**：填入步骤 1 获取的镜像地址：
     ```text
     ghcr.io/<你的github用户名小写>/couple-ledger-server:latest
     ```
   - **Usage / 资源规格**：`0.2 CPU`、`256 MB` 内存、Replicas `1`（NestJS 轻量运行完全足够）。
   - **Network（网络与公网访问）**：
     - **Container Port**：`3100`
     - **Public Access**：**开启**（ClawCloud 会自动分配免费 `https://xxxx.ap-southeast-1.clawcloudrun.com` 域名）。
   - **Environment Variables（环境变量）**，逐项添加：

     | Key | Value | 说明 |
     | :--- | :--- | :--- |
     | `NODE_ENV` | `production` | 生产模式，禁止回退默认开发密钥 |
     | `PORT` | `3100` | 与上方容器端口保持一致 |
     | `DB_HOST` | `<步骤2的MySQL内网Host>` | 同区域内网直连 |
     | `DB_PORT` | `3306` | MySQL 端口 |
     | `DB_USERNAME` | `root` | 步骤 2 的用户名 |
     | `DB_PASSWORD` | `<步骤2的MySQL密码>` | 步骤 2 的密码 |
     | `DB_DATABASE` | `couple_ledger` | 步骤 2 创建的库名 |
     | `DB_SYNCHRONIZE` | `true` | 首次启动自动建表 |
     | `DB_SSL` | `false` | ClawCloud 内网直连填 `false` |
     | `JWT_SECRET` | `<上方生成的随机密钥1>` | 必填，切勿泄露 |
     | `JWT_EXPIRES_IN` | `7d` | AccessToken 有效期 |
     | `JWT_REFRESH_SECRET` | `<上方生成的随机密钥2>` | 必填，与密钥 1 不同 |
     | `JWT_REFRESH_EXPIRES_IN` | `30d` | RefreshToken 有效期 |

     > 提示：后端也支持直接填写一条 `DATABASE_URL=mysql://root:密码@内网Host:3306/couple_ledger` 替代分项的 `DB_HOST`/`DB_PORT`/`DB_USERNAME`/`DB_PASSWORD`/`DB_DATABASE`。

3. 点击 **Deploy Application**，等待状态变为 **Running**。

---

## 五、步骤 4：公网连通性验证与双人接入

### 1. 验证后端健康接口
在手机或电脑浏览器直接访问（注意末尾加 `/api/health`）：
```text
https://<ClawCloud分配的公网域名>/api/health
```
返回如下 JSON 即表示部署成功且公网 HTTPS 正常：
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
- **方式 1（已安装 App，零重装）**：
  打开 App -> 登录页右上角点击 **「⚙️ 服务器设置」** -> 填入：
  ```text
  https://<ClawCloud分配的公网域名>/api
  ```
  保存后，两人各自注册账号并在「我的 / 情侣空间」中通过 6 位邀请码或扫码绑定即可。
- **方式 2（重新打包预置公网地址，开箱即用）**：
  在 GitHub 仓库 -> **Actions** -> **`Build Mobile APK & Unsigned IPA`** -> 点击 **Run workflow**，在 `api_base_url` 中直接填入 `https://<ClawCloud分配的公网域名>/api`，打包下载安装后无需手动配置服务器地址。

---

## 六、后续运维小贴士

- **额度观察**：部署运行 2~3 天后，在 ClawCloud 控制台 **Cost Center** 查看日均消耗，确保「数据库 + 后端」月均折算在 \$5 免费额度内。若日后发现 MySQL 占用额度偏高，可随时将数据库迁移至免费的 TiDB Cloud Serverless（新加坡节点），在 ClawCloud 环境变量中更新 `DB_HOST`/`DB_PORT`/`DB_USERNAME`/`DB_PASSWORD` 并将 `DB_SSL` 改为 `true` 即可零代码切换。
- **后端升级**：以后修改 `server/` 代码并推送到 GitHub 后，等待 Actions 构建完新镜像，在 ClawCloud App Launchpad 点击 **Update / Restart** 即可拉取最新 `latest` 镜像生效。
