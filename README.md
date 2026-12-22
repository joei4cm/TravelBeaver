# TravelBeaver 河狸漫旅

一款优雅有质感、高性能且面向 **GitHub Pages** 的旅行计划与影像集锦手帐应用。

## 核心功能

- **Gmail & GitHub 登录**：支持使用 Gmail 与 GitHub 账号登录（GitHub 自动拉取公开头像与显示名称；每个账号拥有独立的本地存储空间），也支持在设置中配置可选的 OAuth Client ID。
- **Google Maps 地点导入与智能排期**：
  - 粘贴 Google Maps 分享链接（`/place/名称/@lat,lng`、`?q=lat,lng` 或 `名称, 纬度, 经度`）。
  - 导入 Google Takeout GeoJSON（`Saved Places.json`）或 CSV 文件。
  - 内置精选目的地模板，一键自动按最近邻路径规划每日顺序与时间。
- **多视图行程规划与跟踪**：
  - **行程与地图分栏视图**：同步联动交互式 Leaflet 地图、路线折线、直线里程提示、拖拽排序与完成状态追踪。
  - **周历视图**：07:00–23:00 小时级时间轴，支持跨天 / 跨时段拖拽重排。
  - **月历视图**：全局俯瞰行程跨度、每日安排与完成进度，点击日期直达详情。
- **旅途相册**：支持拖拽上传多张照片，通过 Canvas 自动压缩并持久化保存至浏览器 IndexedDB，配有键盘操作灯箱预览。
- **旅行计划集锦**：自动生成杂志排版风格的旅行集锦页面，包含全幅封面、统计数据、路线地图快照、每日章节与照片墙；支持一键导出 **高清海报 PNG**、**打印 / 导出 PDF** 及 **复制 Markdown**。

## 本地运行

```bash
npm install
npm run dev
```

## 构建与部署

```bash
npm run build
```

推送到 `main` 分支后，GitHub Actions（`.github/workflows/deploy.yml`）会自动构建并发布到 GitHub Pages：

`https://joei4cm.github.io/TravelBeaver/`
