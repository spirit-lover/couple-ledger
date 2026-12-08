# 双人记账 (Couple Ledger)

面向情侣双人独立记账、实时透明互看与共同生活财务协同的全栈应用。

- **后端 (`server/`)**：`NestJS 11` + `TypeORM` + `MySQL 8.4` + `JWT` + `@nestjs/schedule`
- **移动端 (`mobile/`)**：`React Native` (`Expo SDK 58`) + `TypeScript` + `React Navigation` + `Zustand` + `Axios` + `react-native-svg`
- **双端打包**：
  - **Android `.apk`**：支持 Windows 本机 Gradle 离线直出，或通过 GitHub Actions 云端自动构建。
  - **iOS `.ipa`**：内置 `.github/workflows/build-mobile.yml` 云端 `macos-15` 工作流，自动产出**未签名 `CoupleLedger-unsigned.ipa`**（下载后可用爱思助手 / Sideloadly / AltStore / SideStore 自签安装到真机）。

---

## 一、核心功能特性（P0 + P1 + P2 全量覆盖）

1. **基础记账体验**：支出 / 收入 / 账户互转 / 关联退款冲抵；内置带 `+` `-` 算式实时求值的数字键盘；预设 16 个高频收支分类并支持自定义增改、排序与停用；支持备注、快捷标签与 1～3 张小票凭证（支持相机直接拍摄或相册选图及高清大图预览）；支持**流水列表 / 月历格子视图**一键切换与**多维筛选抽屉（归属/分类/金额区间/关键词）**。
2. **情侣协同与互看**：独立注册登录；通过 **6 位专属邀请码或相机扫码**一对一绑定情侣空间，记录并编辑恋爱纪念日天数；支持 **「双人合并 / 我的账单 / TA 的账单」** 三视角秒切；支持标记「共同开销」、**「惊喜私密账单（对伴侣防剧透隐藏 + 一键公开）」**、账单表情点赞与留言评论、**情侣互动未读消息提醒与一键已读**、**共同消费 AA 垫付净差额核算（支持默认 50:50 或自定义分摊额）与一键平账**。
3. **资产、预算与存钱罐**：管理微信、支付宝、储蓄卡、现金、信用卡/花呗多账户，实时计算净资产/总资产/总负债；支持个人月预算与情侣共同月预算超支预警；支持**情侣共同心愿存钱罐（含截止日、双方存取记录明细与贡献统计）**。
4. **多维统计与效率安全**：周 / 月 / 年收支趋势柱状图、分类占比环形图、双人消费贡献对比与大额排行；支持**周期自动记账**、**微信支付 / 支付宝 CSV 账单智能识别（兼容 GB18030/UTF-8 编码与交易单号防重）导入**、Excel 兼容 CSV 导出、**每晚 21:00 本地记账提醒**、**指纹/FaceID/4位密码隐私锁**以及**深色模式**。

---

## 二、本地开发启动指南

### 1. 初始化 MySQL 数据库

确保本地 MySQL 8.x 已启动，执行建库脚本：

```powershell
mysql -u root -p < ./server/sql/init.sql
```

复制并按你本机 MySQL 账号密码修改后端环境变量：

```powershell
Copy-Item ./server/.env.example ./server/.env
```

### 2. 启动 NestJS 后端服务

```powershell
pnpm run dev:server
# 默认监听: http://127.0.0.1:3100/api (首次启动将通过 TypeORM 自动同步创建全部 12 张数据表)
```

### 3. 启动移动端调试

```powershell
pnpm run dev:mobile
```

> 真机调试或安装打包后的应用时，可在登录页右上角点击 **「⚙️ 服务器设置」** 填写电脑局域网 IP 或云服务器地址（如 `http://192.168.1.x:3100/api`），无需重新编译安装包即可动态切换后端地址。

---

## 三、打包 `.apk` 与未签名 `.ipa` 指南

### 方式 A：通过 GitHub Actions 云端一键同时生成 `.apk` 与未签名 `.ipa`（推荐）

1. 将本目录推送到你的 GitHub 仓库（公开或私有仓库均可）。
2. 进入 GitHub 仓库页面 -> **Actions** -> 选择 **`Build Mobile APK & Unsigned IPA`**。
3. 点击右侧 **`Run workflow`**：
   - `platform`：可选择 `all`（同时打 iOS + Android）、`ios` 或 `android`；
   - `api_base_url`：可预置你的后端 API 地址（后续在 App 内也可随时修改）。
4. 构建完成后，在底部 **Artifacts** 下载：
   - `CoupleLedger-ios-unsigned-ipa` -> 解压获得 **`CoupleLedger-unsigned.ipa`**（使用爱思助手 / AltStore / SideStore / Sideloadly 自签安装到 iPhone）。
   - `CoupleLedger-android-release-apk` -> 解压获得 **`CoupleLedger-release.apk`**（Android 手机直接安装）。

### 方式 B：Windows 本机离线打包 Android `.apk`

本机已安装 `JDK 17` 与 `ANDROID_HOME` 时，可在根目录直接运行：

```powershell
pnpm run build:apk:local
```

构建完成后将在 `mobile/CoupleLedger-release.apk` 输出安装包。
