# 海狸旅行 · 移动端与 iOS / Android 原生 App 打包指南

本项目已完整支持三种移动端形态：

## 1. PWA（免上架，立即安装到手机桌面）
已配置 `public/manifest.json` 与 iOS/Android Meta 标签：
- **iOS Safari**：打开 `https://joei4cm.github.io/TravelBeaver/` → 点击底部分享按钮 → **添加到主屏幕**。
- **Android Chrome**：打开网页 → 右上角菜单 → **安装应用 / 添加到主屏幕**。

## 2. iOS & Android 原生 App（Capacitor）
仓库已预置 `capacitor.config.ts`（App ID: `com.joei4cm.travelbeaver`，深链接协议：`travelbeaver://auth?token=...`）。

### 一键初始化原生工程
在本地终端（需要 Node.js 22+；iOS 需 macOS + Xcode，Android 需 Android Studio）：

```bash
# 1. 安装 Capacitor CLI 与双端运行时
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android

# 2. 构建最新前端包
npm run build

# 3. 添加原生工程并同步资源
npx cap add ios
npx cap add android
npx cap sync

# 4. 打开 Xcode 或 Android Studio 编译真机 / 打包上架
npx cap open ios
npx cap open android
```

### 原生 App OAuth 回调配置
Cloudflare Worker 已内置 `redirect=app` 深链接支持：
- `GET /auth/google/login?redirect=app` → 授权后回调 `travelbeaver://auth?token=<JWT>`
- `GET /auth/github/login?redirect=app` → 授权后回调 `travelbeaver://auth?token=<JWT>`
- `GET /auth/wechat/login?redirect=app` → 授权后回调 `travelbeaver://auth?token=<JWT>`

## 3. 微信登录配置说明
在 GitHub Repo Secrets 中添加以下密钥并重新运行 **`Deploy Cloudflare Worker API`**：
- `WECHAT_APP_ID`：微信开放平台（网站应用）AppID
- `WECHAT_APP_SECRET`：微信开放平台（网站应用）AppSecret

> 注意：微信开放平台网站应用需企业主体认证与已备案域名，并将授权回调域指向你的 Worker 域名（回调路径：`/auth/wechat/callback`）。
