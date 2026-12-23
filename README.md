<div align="center">

<img src="public/favicon.svg" width="76" height="76" alt="海狸旅行 TravelBeaver Logo" />

# 海狸旅行 · TravelBeaver

*把散落的心动，折成一本地图；让每一段远行，都有被温柔珍藏的模样。*

[![Live Demo](https://img.shields.io/badge/在线体验-GitHub%20Pages-1D4E89?style=flat-square)](https://joei4cm.github.io/TravelBeaver/)
[![Full Film](https://img.shields.io/badge/宣传短片-在线有声播放-C47A52?style=flat-square)](https://joei4cm.github.io/TravelBeaver/film.html)
[![Native Releases](https://img.shields.io/badge/多端客户端-macOS%20%7C%20Windows%20%7C%20Android%20%7C%20iOS-5D7A6E?style=flat-square)](https://github.com/joei4cm/TravelBeaver/releases)

**[在线体验](https://joei4cm.github.io/TravelBeaver/)** · **[在线观看有声短片](https://joei4cm.github.io/TravelBeaver/film.html)** · **[下载客户端](https://github.com/joei4cm/TravelBeaver/releases)**

</div>

---

## 宣传短片 · 《把日子折成地图》

> 「世界很慢，值得你亲手折成一本地图。」  
> *25 秒文艺风概念短片 · 配原创环境钢琴背景音乐*

<div align="center">

<a href="https://joei4cm.github.io/TravelBeaver/film.html">
  <img src="docs/media/travelbeaver-film.gif" alt="海狸旅行 · 把日子折成地图（文艺风宣传短片预览）" width="100%" />
</a>

<sub>上方为无声循环预览 · <a href="https://joei4cm.github.io/TravelBeaver/film.html">点击打开影院模式播放（带配乐）</a> · <a href="https://joei4cm.github.io/TravelBeaver/media/travelbeaver-film.mp4">直链播放 / 下载 MP4</a></sub>

</div>

---

## 关于海狸旅行

**海狸旅行（TravelBeaver）** 是一款兼顾 **杂志级审美** 与 **高完成度工程体验** 的旅行计划与影像手帐应用。

我们希望做旅行规划不再是一张枯燥的表格——而是把世界铺开在眼前，一边随手收集心动的街角与餐馆，一边在时间轴上缓缓落笔；出发后，它是一张贴合真实道路的随身地图；归来时，它又把沿途的光影装订成一本可以珍藏、分享的旅行集锦。

- **白天如纸，入夜如墨**：默认采用克制温润的 **深蓝色** 主色，内置 6 款质感配色与 **白天 / 黑夜 / 跟随系统** 主题。
- **中文 / English / 日本語**：界面支持多语言即时切换，适配跨境与多语种旅行场景。
- **全端体验**：基于 React + Vite + Leaflet 构建 Web 应用，并通过 Capacitor 与 Electron 提供多端原生客户端体验。

---

## 核心功能一览

### 1. 行程与探索（一体化全屏地图工作台）
- **整幅地图即画布**：将「行程规划」与「发现探索」融为同一视口——全屏实时地图之上悬浮可折叠毛玻璃面板（移动端自动变为可拖拽底部抽屉）。
- **双地图引擎自由切换**：一键切换 **Google 地图（2× Retina 高清瓦片）** 与 **OpenStreetMap**。
- **像 Google Maps 一样点选地点**：轻点地图自动吸附真实 POI（Google Places API New + Nominatim `namedetails` 回退），展示名称、分类与评分；**已加入站点** 直接弹出详情卡片。
- **内嵌街景小窗**：选点后无需跳离页面，直接在地图浮窗中查看街景实况。
- **先收集，再排期**：随时将地点收进 **想去清单**，随后拖拽进任意一天，并按景点、餐馆、住宿、自然公园、购物、交通等类别自动归类筛选。
- **真实道路路线与交通方式**：接入 **OSRM** 实时路径规划，线路紧贴真实道路走向，支持 **公交 / 自驾 / 步行 / 骑行** 四种模式（不同线型、配色与耗时估算），并支持一键跳转 Google Maps 实时导航。
- **探索发现**：支持自定义搜索地区（城市自动补全），实时检索周边美食与景点，触屏端配有底部操作卡，无需右键即可快速添加。

### 2. 日程视图（天 / 周 / 月多维时间轴）
- 支持 **天视图 / 周历视图 / 月历视图** 自由切换。
- 支持同时间段多地点并行排布、跨天/跨时段拖拽调整，以及跨城交通（如航班起降时间）与站点负责人分工。
- 日程事件块按类别以柔和色系呈现，深色/浅色模式下均保持清晰对比度。

### 3. AI 智能规划助手（`models.dev` 目录）
- 接入 **`models.dev`** 实时模型目录（覆盖 330+ 服务商，支持输入关键词搜索定位）。
- 支持 **GitHub Copilot OAuth Device Flow** 一键连接，也支持配置 OpenAI、Anthropic 等各家 API Key。
- 由 Cloudflare Worker 安全代理，结合当前行程与地图数据协助你优化路线、调整节奏与新建计划。

### 4. 账号、云端同步与多人协作
- 完整登录门禁：支持 **Google OAuth 2.0**、**GitHub OAuth 2.0** 与邮箱账号注册/登录。
- **Cloudflare Worker + D1 + R2** 云端后端，行程与敏感配置支持 **AES-256-GCM 静态加密存储**。
- 支持 **分享与多人协作**，可邀请同行伙伴共同编辑并指派行程负责人。

### 5. Google 地图地点导入 & 内置精选模板
- 支持粘贴 Google Maps 分享链接/坐标，或导入 Takeout **GeoJSON / CSV**。
- 内置多份精选范例行程（如京都、大阪·北海道亲子冬季行程等），支持起止日期自由设置与 JSON 本地备份/恢复。

### 6. 旅途相册 & 杂志风旅行集锦
- **IndexedDB** 持久化压缩相册，记录沿途照片与随手笔记。
- 多款杂志封面可选，自动生成排版精致的 **旅行集锦**，支持一键导出 **高清海报 PNG / PDF / Markdown**。

---

## 技术栈与架构

```text
TravelBeaver/
├── src/                      # React 19 + TypeScript + Vite 前端应用
│   ├── components/
│   │   ├── MapWorkspace.tsx  # 一体化全屏地图工作台（日程 + 探索）
│   │   ├── MapView.tsx       # Leaflet + Google 2× / OSM 双引擎地图、POI 吸附、街景小窗
│   │   ├── MapSearchBox.tsx  # 区域/地点搜索定位与快速加入
│   │   ├── ScheduleView.tsx  # 天 / 周 / 月日程时间轴
│   │   ├── AiAssistantDrawer.tsx # AI 规划抽屉
│   │   ├── SettingsModal.tsx # 语言 / 昼夜与主色 / models.dev 模型配置 / 备份
│   │   ├── PhotosView.tsx    # 旅途相册
│   │   └── HighlightReelView.tsx # 杂志风旅行集锦与导出
│   └── utils/                # 主题、云端 API、AI 规划、路由与本地存储
├── cloudflare-worker/        # Cloudflare Worker API（D1 / R2 / OAuth / 加密 / AI 代理）
├── electron/                 # macOS / Windows 桌面客户端入口
├── capacitor.config.ts       # iOS / Android 原生客户端配置
├── docs/media/               # README 宣传短片（MP4 / GIF / 封面图）
└── .github/workflows/        # Pages 部署、Worker 部署与四端 Release 构建流水线
```

---

## 本地开发

```bash
# 安装依赖
npm install

# 启动本地开发服务器
npm run dev

# 类型检查并构建生产包
npm run build

# 预览生产构建
npm run preview
```

### 环境变量（可选）

| 变量名 | 用途 |
| :--- | :--- |
| `VITE_GOOGLE_MAPS_API_KEY` | 启用 Google Places API（New）实时地点吸附与周边检索（构建时注入，不会出现在设置界面） |
| `VITE_API_BASE` | 指向自建 Cloudflare Worker 后端地址 |

---

## 部署与多端发布

仓库内置三条 GitHub Actions 自动化流水线：

1. **GitHub Pages（`.github/workflows/deploy.yml`）**：推送 `main` 后自动构建并发布至 [joei4cm.github.io/TravelBeaver](https://joei4cm.github.io/TravelBeaver/)。
2. **Cloudflare Worker（`.github/workflows/deploy-worker.yml`）**：自动部署后端 API、D1 数据库与 R2 存储。
3. **多端原生客户端（`.github/workflows/release-native.yml`）**：自动打包并发布 **macOS**（`.dmg` / `.zip`）、**Windows**（`.exe`）、**Android**（`.apk`）与 **iOS**（unsigned `.ipa`）。

---

<div align="center">

*去见山，去见海，去见更自由的自己。*

</div>
