export type AppLang = 'zh-CN' | 'en' | 'ja'

const KEY_LANG = 'travelbeaver_lang_v1'

export const LANG_LABELS: Record<AppLang, { short: string; label: string }> = {
  'zh-CN': { short: '中', label: '简体中文' },
  en: { short: 'EN', label: 'English' },
  ja: { short: '日', label: '日本語' },
}

export function loadLanguage(): AppLang {
  try {
    const saved = localStorage.getItem(KEY_LANG) as AppLang | null
    if (saved === 'zh-CN' || saved === 'en' || saved === 'ja') return saved
  } catch {
    // ignore storage errors
  }
  return 'zh-CN'
}

export function saveLanguage(lang: AppLang): void {
  try {
    localStorage.setItem(KEY_LANG, lang)
  } catch {
    // ignore storage errors
  }
}

export const MESSAGES: Record<
  AppLang,
  {
    brandName: string
    navItinerary: string
    navExplore: string
    navSchedule: string
    navWeek: string
    navMonth: string
    navPhotos: string
    navHighlight: string
    btnCollaborate: string
    btnImportPlaces: string
    btnLogin: string
    myTrips: string
    newTrip: string
    switchAccount: string
    settings: string
    logout: string
    statStops: string
    statDistance: string
    statBudget: string
    statProgress: string
    daysSuffix: string
    peopleSuffix: string
    modeDriving: string
    modeWalking: string
    modeCycling: string
    modeTransit: string
    mapOsm: string
    mapGoogle: string
    addPlace: string
    settingsTitle: string
    settingsSub: string
    settingsLang: string
    settingsGmapsKey: string
    settingsGmapsHint: string
    settingsBackupTitle: string
    settingsExportJson: string
    settingsRestoreJson: string
    settingsResetDemo: string
    cancel: string
    saveSettings: string
    close: string
    navNavigate: string
    routingLoading: string
    allDays: string
    viewAllRoutes: string
    exploreDiscover: string
    exploreRoute: string
    exploreSearchPlaceholder: string
    exploreSearchBtn: string
    exploreNearbyBtn: string
    highlightTitle: string
    highlightCopyMd: string
    highlightCopied: string
    highlightPrint: string
    highlightExportPng: string
  }
> = {
  'zh-CN': {
    brandName: '海狸旅行',
    navItinerary: '行程与探索',
    navExplore: '发现探索',
    navSchedule: '日程视图',
    navWeek: '周历视图',
    navMonth: '月历视图',
    navPhotos: '旅途相册',
    navHighlight: '旅行集锦',
    btnCollaborate: '协作',
    btnImportPlaces: '导入地点',
    btnLogin: '登录',
    myTrips: '我的旅行计划',
    newTrip: '新建空白行程',
    switchAccount: '切换 Gmail / GitHub 账号',
    settings: '偏好设置与数据备份',
    logout: '退出登录',
    statStops: '地点',
    statDistance: '预计里程',
    statBudget: '预估预算',
    statProgress: '完成进度',
    daysSuffix: '天',
    peopleSuffix: '人',
    modeDriving: '自驾',
    modeWalking: '步行',
    modeCycling: '骑行',
    modeTransit: '公交',
    mapOsm: 'OpenStreetMap',
    mapGoogle: 'Google 地图',
    addPlace: '添加地点',
    settingsTitle: '偏好设置与数据备份',
    settingsSub: '切换界面语言、配置可选地图检索 Key，或备份还原行程数据',
    settingsLang: '界面语言',
    settingsGmapsKey: 'Google Maps API Key（可选 · Places 实时检索）',
    settingsGmapsHint:
      '配置后「发现探索」和「导入地点 → Google 搜选」将优先调用 Google Places API (New)；留空则自动使用免 Key 的 OpenStreetMap 实时引擎。',
    settingsBackupTitle: '行程数据备份与恢复',
    settingsExportJson: '导出 JSON 备份',
    settingsRestoreJson: '恢复 JSON 备份',
    settingsResetDemo: '重置示例数据',
    cancel: '取消',
    saveSettings: '保存设置',
    close: '关闭',
    navNavigate: '导航',
    routingLoading: '正在查询实时道路路线…',
    allDays: '全部日程',
    viewAllRoutes: '查看全部路线',
    exploreDiscover: '找美食 & 全人群景点',
    exploreRoute: '实时找路线 & 对比',
    exploreSearchPlaceholder: '搜索城市、餐厅或景点',
    exploreSearchBtn: '搜索',
    exploreNearbyBtn: '实时检索周边',
    highlightTitle: '旅行计划集锦 · 杂志排版预览',
    highlightCopyMd: '复制 Markdown',
    highlightCopied: '已复制',
    highlightPrint: '打印 / 导出 PDF',
    highlightExportPng: '导出高清海报 PNG',
  },
  en: {
    brandName: 'TravelBeaver',
    navItinerary: 'Plan & Explore',
    navExplore: 'Explore',
    navSchedule: 'Schedule',
    navWeek: 'Week',
    navMonth: 'Month',
    navPhotos: 'Photos',
    navHighlight: 'Highlights',
    btnCollaborate: 'Share',
    btnImportPlaces: 'Import',
    btnLogin: 'Sign in',
    myTrips: 'My Trips',
    newTrip: 'New Blank Trip',
    switchAccount: 'Switch Google / GitHub Account',
    settings: 'Preferences & Backup',
    logout: 'Sign out',
    statStops: 'Stops',
    statDistance: 'Est. Distance',
    statBudget: 'Est. Budget',
    statProgress: 'Progress',
    daysSuffix: 'days',
    peopleSuffix: 'travelers',
    modeDriving: 'Drive',
    modeWalking: 'Walk',
    modeCycling: 'Bike',
    modeTransit: 'Transit',
    mapOsm: 'OpenStreetMap',
    mapGoogle: 'Google Maps',
    addPlace: 'Add Place',
    settingsTitle: 'Preferences & Data Backup',
    settingsSub: 'Choose language, optional Google Maps API key, or export/restore trips',
    settingsLang: 'Language',
    settingsGmapsKey: 'Google Maps API Key (Optional · Places Search)',
    settingsGmapsHint:
      'Used by Explore and Google Search Import for live Places API (New) results. Falls back to OpenStreetMap when empty.',
    settingsBackupTitle: 'Trip Backup & Restore',
    settingsExportJson: 'Export JSON Backup',
    settingsRestoreJson: 'Restore JSON Backup',
    settingsResetDemo: 'Reset Sample Trips',
    cancel: 'Cancel',
    saveSettings: 'Save',
    close: 'Close',
    navNavigate: 'Directions',
    routingLoading: 'Loading road route…',
    allDays: 'All Days',
    viewAllRoutes: 'All Routes',
    exploreDiscover: 'Food & Sights',
    exploreRoute: 'Route Finder',
    exploreSearchPlaceholder: 'Search cities, restaurants, or sights',
    exploreSearchBtn: 'Search',
    exploreNearbyBtn: 'Search Nearby',
    highlightTitle: 'Trip Highlights · Editorial Magazine',
    highlightCopyMd: 'Copy Markdown',
    highlightCopied: 'Copied',
    highlightPrint: 'Print / PDF',
    highlightExportPng: 'Export Poster PNG',
  },
  ja: {
    brandName: 'ビーバー旅',
    navItinerary: '旅程・探索',
    navExplore: 'スポット探索',
    navSchedule: 'スケジュール',
    navWeek: '週間予定',
    navMonth: '月間予定',
    navPhotos: 'アルバム',
    navHighlight: '旅のまとめ',
    btnCollaborate: '共有',
    btnImportPlaces: '場所取込',
    btnLogin: 'ログイン',
    myTrips: 'マイ旅行プラン',
    newTrip: '新規プラン作成',
    switchAccount: 'Google / GitHub 切替',
    settings: '設定・バックアップ',
    logout: 'ログアウト',
    statStops: 'スポット',
    statDistance: '総距離',
    statBudget: '予算目安',
    statProgress: '進捗',
    daysSuffix: '日間',
    peopleSuffix: '名',
    modeDriving: '車',
    modeWalking: '徒歩',
    modeCycling: '自転車',
    modeTransit: '電車/バス',
    mapOsm: 'OpenStreetMap',
    mapGoogle: 'Google マップ',
    addPlace: '場所を追加',
    settingsTitle: '設定・バックアップ',
    settingsSub: '表示言語の切替、Google Maps API キー設定、データバックアップ',
    settingsLang: '表示言語',
    settingsGmapsKey: 'Google Maps API Key（任意・Places 検索）',
    settingsGmapsHint:
      '設定するとスポット検索で Google Places API (New) を優先利用します。未設定時は OpenStreetMap を自動利用します。',
    settingsBackupTitle: '旅行データバックアップ・復元',
    settingsExportJson: 'JSON を書き出し',
    settingsRestoreJson: 'JSON を復元',
    settingsResetDemo: 'サンプルを復元',
    cancel: 'キャンセル',
    saveSettings: '保存する',
    close: '閉じる',
    navNavigate: 'ナビ',
    routingLoading: 'ルートを取得中…',
    allDays: '全日程',
    viewAllRoutes: '全ルート表示',
    exploreDiscover: 'グルメ・観光スポット',
    exploreRoute: 'ルート検索・比較',
    exploreSearchPlaceholder: '都市・レストラン・観光地を検索',
    exploreSearchBtn: '検索',
    exploreNearbyBtn: '周辺を検索',
    highlightTitle: '旅のまとめ · マガジン表示',
    highlightCopyMd: 'Markdown コピー',
    highlightCopied: 'コピー完了',
    highlightPrint: '印刷 / PDF 出力',
    highlightExportPng: 'ポスター PNG 保存',
  },
}
