import type { ExplorePlace, PlaceCategory, TravelStop, Trip } from '../types/travel'
import { getStoredToken } from './cloudApi'
import { searchGeocodeNominatim } from './explore'
import { loadGoogleMapsApiKey, searchGooglePlacesLive } from './googleMapsApi'

export type AiProviderId = string

export interface CatalogModel {
  id: string
  name: string
  reasoning: boolean
  toolCall: boolean
  structuredOutput: boolean
  contextLimit: number
  costInput: number | null
  costOutput: number | null
}

export interface CatalogProvider {
  id: string
  name: string
  api: string
  npm: string
  env: string[]
  authMode: 'copilot_device' | 'api_key'
  featured: boolean
  models: CatalogModel[]
}

export interface ModelsCatalog {
  updatedAt: string
  source: string
  providers: CatalogProvider[]
}

export interface AiConfigState {
  configured: boolean
  provider: AiProviderId
  npm?: string
  authType?: 'copilot_device' | 'api_key'
  baseUrl: string
  model: string
  hasApiKey: boolean
  apiKeyMasked?: string
  storageMode: 'cloud' | 'local' | 'none'
}

export interface CopilotDeviceStart {
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresIn: number
  interval: number
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL?.trim() || '').replace(/\/+$/, '')
let catalogMemoryCache: ModelsCatalog | null = null

function getAuthToken(): string {
  return getStoredToken() || ''
}

export function isCloudAiReady(): boolean {
  return Boolean(API_BASE && getAuthToken())
}

export async function fetchModelsCatalog(): Promise<ModelsCatalog> {
  if (catalogMemoryCache) return catalogMemoryCache
  const token = getAuthToken()
  if (!API_BASE || !token) {
    throw new Error('请先使用 Google 或 GitHub 登录云端账号以拉取 models.dev 模型目录')
  }
  const res = await fetch(`${API_BASE}/api/ai/catalog`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data?.error || '无法加载 models.dev 模型目录')
  }
  catalogMemoryCache = data as ModelsCatalog
  return catalogMemoryCache
}

export async function startCopilotDeviceFlow(): Promise<CopilotDeviceStart> {
  const token = getAuthToken()
  if (!API_BASE || !token) {
    throw new Error('请先使用 Google 或 GitHub 登录后再连接 GitHub Copilot')
  }
  const res = await fetch(`${API_BASE}/api/ai/copilot/device/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.deviceCode) {
    throw new Error(data?.error || '启动 GitHub Copilot 授权失败')
  }
  return data as CopilotDeviceStart
}

export async function pollCopilotDeviceFlow(
  deviceCode: string,
  model: string,
): Promise<{
  status: 'pending' | 'slow_down' | 'approved' | 'error'
  interval?: number
  error?: string
  config?: AiConfigState
}> {
  const token = getAuthToken()
  const res = await fetch(`${API_BASE}/api/ai/copilot/device/poll`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ deviceCode, model }),
  })
  const data = await res.json().catch(() => ({}))
  if (data?.status === 'approved') {
    return {
      status: 'approved',
      config: {
        configured: true,
        provider: 'github-copilot',
        npm: '@ai-sdk/openai-compatible',
        authType: 'copilot_device',
        baseUrl: data.baseUrl || 'https://api.githubcopilot.com',
        model: data.model || model,
        hasApiKey: true,
        apiKeyMasked: data.apiKeyMasked || 'ghu_••••(Copilot OAuth)',
        storageMode: 'cloud',
      },
    }
  }
  if (!res.ok) {
    return { status: 'error', error: data?.error || 'Copilot 授权失败' }
  }
  return {
    status: data?.status || 'pending',
    interval: data?.interval,
    error: data?.error,
  }
}

export async function fetchAiConfigStatus(): Promise<AiConfigState> {
  const token = getAuthToken()
  if (API_BASE && token) {
    try {
      const res = await fetch(`${API_BASE}/api/ai/config`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) {
        const d = await res.json()
        if (d?.configured) {
          return {
            configured: true,
            provider: d.provider || 'custom',
            npm: d.npm || '@ai-sdk/openai-compatible',
            authType: d.authType || 'api_key',
            baseUrl: d.baseUrl || '',
            model: d.model || '',
            hasApiKey: Boolean(d.hasApiKey),
            apiKeyMasked: d.apiKeyMasked || '',
            storageMode: 'cloud',
          }
        }
      }
    } catch {
      // fall through
    }
  }

  return {
    configured: false,
    provider: 'github-copilot',
    npm: '@ai-sdk/openai-compatible',
    authType: 'copilot_device',
    baseUrl: 'https://api.githubcopilot.com',
    model: 'gpt-4o',
    hasApiKey: false,
    storageMode: 'none',
  }
}

export async function saveAiConfig(input: {
  provider: AiProviderId
  npm?: string
  authType?: 'copilot_device' | 'api_key'
  baseUrl: string
  model: string
  apiKey?: string
}): Promise<AiConfigState> {
  const token = getAuthToken()
  if (!API_BASE || !token) {
    throw new Error('请先使用 Google 或 GitHub 登录云端账号后再保存加密模型配置')
  }
  const res = await fetch(`${API_BASE}/api/ai/config`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || '保存云端配置失败')
  return {
    configured: true,
    provider: data.provider || input.provider,
    npm: data.npm || input.npm || '@ai-sdk/openai-compatible',
    authType: data.authType || input.authType || 'api_key',
    baseUrl: data.baseUrl || input.baseUrl,
    model: data.model || input.model,
    hasApiKey: true,
    apiKeyMasked: data.apiKeyMasked || '••••••••',
    storageMode: 'cloud',
  }
}

export async function deleteAiConfig(): Promise<void> {
  const token = getAuthToken()
  if (API_BASE && token) {
    await fetch(`${API_BASE}/api/ai/config`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {})
  }
}

function isTransientNetworkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '')
  return /load failed|failed to fetch|networkerror|network request failed|abort/i.test(msg)
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function callLlmViaWorker(
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[],
  options?: {
    json?: boolean
    temperature?: number
    maxTokens?: number
    onRetry?: () => void
  },
): Promise<string> {
  const token = getAuthToken()
  if (!API_BASE || !token) {
    throw new Error('请先使用 Google 或 GitHub 登录后再召唤小狸')
  }

  const body: Record<string, unknown> = {
    messages,
    temperature: options?.temperature ?? 0.35,
    maxTokens: options?.maxTokens ?? 2600,
  }
  if (options?.json) body.responseFormat = 'json_object'

  const maxAttempts = 2
  let lastErr: unknown = null

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 80000)
    try {
      const res = await fetch(`${API_BASE}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxAttempts) {
          options?.onRetry?.()
          await new Promise((r) => setTimeout(r, 900))
          continue
        }
        throw new Error(data?.error || `模型代理请求失败 (${res.status})`)
      }
      return String(data?.content || '')
    } catch (err) {
      lastErr = err
      if (attempt < maxAttempts && isTransientNetworkError(err)) {
        options?.onRetry?.()
        await new Promise((r) => setTimeout(r, 900))
        continue
      }
      break
    } finally {
      clearTimeout(timer)
    }
  }

  if (isTransientNetworkError(lastErr)) {
    throw new Error(
      '连接超时或网络波动（Load failed）。长提示词已自动重试一次，建议精简描述或分天发给小狸，或在「设置 → AI 模型配置」换用响应更快的模型。',
    )
  }
  throw lastErr instanceof Error ? lastErr : new Error('请求失败，请检查模型配置后重试。')
}

function safeParseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T
  } catch {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
    if (fenced) {
      try {
        return JSON.parse(fenced[1]) as T
      } catch {
        return null
      }
    }
    const obj = raw.match(/\{[\s\S]*\}/)
    if (obj) {
      try {
        return JSON.parse(obj[0]) as T
      } catch {
        return null
      }
    }
    return null
  }
}

export type AiPlanChange =
  | {
      type: 'add_stop'
      dayIndex: number
      startTime: string
      durationMinutes: number
      notes?: string
      place: ExplorePlace
    }
  | {
      type: 'update_stop'
      stopId: string
      title: string
      patch: Partial<
        Pick<
          TravelStop,
          'title' | 'subtitle' | 'startTime' | 'endTime' | 'durationMinutes' | 'notes' | 'category' | 'status' | 'assignees'
        >
      >
      summary: string
    }
  | {
      type: 'move_stop'
      stopId: string
      title: string
      targetDayIndex: number
      startTime?: string
    }
  | {
      type: 'remove_stop'
      stopId: string
      title: string
    }

export interface AiExperience {
  highlights?: string[]
  warnings?: string[]
  tips?: string[]
}

export interface AiPlanResult {
  reply: string
  action: 'create_trip' | 'update_trip' | 'none'
  searchedPlacesCount: number
  experience?: AiExperience
  newTrip?: Trip
  changes?: AiPlanChange[]
}

export async function runGroundedAiPlanner(
  userPrompt: string,
  activeTrip: Trip,
  onProgress?: (stage: string) => void,
  preferredMode: 'auto' | 'create_trip' = 'auto',
): Promise<AiPlanResult> {
  const isLongPrompt = userPrompt.length > 180
  const retryNotice = () => onProgress?.('连接波动，小狸正在自动重试…')

  // ── Stage 1: Ask LLM what real-world places/queries to search ──
  onProgress?.('正在理解需求并规划实时检索词…')
  const stage1Sys = `你是海狸旅行的规划助手。请分析用户请求并返回 JSON：
{
  "intent": "create_trip" | "update_trip" | "answer",
  "searchQueries": ["关键词1", "关键词2", ...]
}
规则：
1. ${preferredMode === 'create_trip' ? '用户已明确要求新建行程，intent 必须为 "create_trip"。' : '如果用户想新建行程，intent 为 "create_trip"。'}给出 3~6 个具体城市+地标/美食/景点搜索词（如 "东京 浅草寺"、"东京 咖啡"）。
2. 如果用户想向现有行程加餐厅/景点或优化，intent 为 "update_trip"，只给需要联网查的新地点搜索词（若只是重排已有地点，可留空数组 []）。
3. 仅返回合法 JSON，不要多余文字。`

  const stage1Raw = await callLlmViaWorker(
    [
      { role: 'system', content: stage1Sys },
      {
        role: 'user',
        content: `当前行程：「${activeTrip.title}」（${activeTrip.region}，${activeTrip.startDate} 起共 ${activeTrip.days} 天，已有 ${activeTrip.stops.length} 个节点）。\n用户请求：${userPrompt}`,
      },
    ],
    { json: true, temperature: 0.2, maxTokens: 450, onRetry: retryNotice },
  )

  const planMeta = safeParseJson<{
    intent?: 'create_trip' | 'update_trip' | 'answer'
    searchQueries?: string[]
  }>(stage1Raw) || {
    intent: preferredMode === 'create_trip' ? 'create_trip' : 'update_trip',
    searchQueries: [],
  }
  const effectiveIntent =
    preferredMode === 'create_trip' ? 'create_trip' : planMeta.intent || 'update_trip'

  // ── Stage 2: Execute live Google Places (fallback: Nominatim) searches with strict timeout ──
  const queries = (planMeta.searchQueries || []).filter(Boolean).slice(0, 6)
  const verifiedPlaces: ExplorePlace[] = []
  const seenKey = new Set<string>()

  if (queries.length > 0) {
    onProgress?.(`正在联网检索真实地点（${queries.length} 组）…`)
    const gKey = loadGoogleMapsApiKey()
    const results = await Promise.all(
      queries.map((q) =>
        withTimeout(
          (async () => {
            try {
              if (gKey) {
                const g = await searchGooglePlacesLive(q, undefined, undefined, gKey, 0)
                if (g.length > 0) return g.slice(0, 3)
              }
              const n = await searchGeocodeNominatim(q)
              return n.slice(0, 3).map((h, i) => ({
                id: `osm-${Date.now()}-${i}`,
                title: h.title,
                subtitle: h.subtitle,
                category: 'sight' as PlaceCategory,
                lat: h.lat,
                lng: h.lng,
                address: h.subtitle,
                audiences: ['solo', 'couple'] as ExplorePlace['audiences'],
                notes: h.subtitle || '',
                source: 'osm_live' as const,
              }))
            } catch {
              return []
            }
          })(),
          6500,
          [],
        ),
      ),
    )
    for (const list of results) {
      for (const p of list) {
        const k = `${p.title}|${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`
        if (seenKey.has(k)) continue
        seenKey.add(k)
        verifiedPlaces.push(p)
      }
    }
  }

  // Build indexed reference map (compact to avoid huge payloads on long prompts)
  const placeMap = new Map<string, ExplorePlace>()
  const placeCatalog = verifiedPlaces.slice(0, isLongPrompt ? 16 : 20).map((p, idx) => {
    const ref = `P${idx + 1}`
    placeMap.set(ref, p)
    return {
      ref,
      title: p.title,
      category: p.category,
      rating: p.rating,
      address: p.address ? p.address.slice(0, 48) : undefined,
    }
  })

  const compactStops =
    effectiveIntent === 'create_trip' && isLongPrompt
      ? [] // Keep payload lean when directly creating a brand-new trip from a long prompt
      : activeTrip.stops.map((s) => ({
          id: s.id,
          dayIndex: s.dayIndex,
          endDayIndex: s.endDayIndex,
          startTime: s.startTime,
          endTime: s.endTime,
          durationMinutes: s.durationMinutes,
          title: s.title,
          category: s.category,
          transitType: s.transitType,
          status: s.status,
          notes: s.notes ? s.notes.slice(0, 80) : undefined,
          assignees: s.assignees,
          lat: Number(s.lat.toFixed(4)),
          lng: Number(s.lng.toFixed(4)),
        }))

  // ── Stage 3: Ask LLM to produce structured grounded action plan + experience notes ──
  onProgress?.('正在结合真实地点与合理节奏编排方案…')
  const stage2Sys = `你是海狸旅行的资深行程规划师「小狸」。
【核心原则】
1. 地点真实性：优先使用 verifiedPlaces 清单的 ref（如 "P1"）；新建行程时，如果用户点名了清单里没有的真实地点，也允许填写 "title"（不要编造经纬度），前端会自动联网定位。
2. 修改/移动/删除已有日程时，准确引用 currentTrip.stops 里的 id（0-based dayIndex：第1天为0，第2天为1，想去清单为-1）。
3. **更科学的时间规划**：
   - 按品类给足真实停留时长（博物馆/主题乐园 90~150 分钟、地标景点 60~90 分钟、正餐 60~75 分钟、咖啡/小店 45~60 分钟、公园 60~120 分钟）。
   - 相邻节点之间预留 15~45 分钟通勤与缓冲时间，严禁时间重叠。
   - 合理安排用餐窗口（午餐 11:30~13:30，晚餐 17:30~19:30），同一天尽量把地理位置接近的景点排在一起减少折返。
   - 留意开放时间、季节昼夜、带娃/老人节奏、入住/退房与机场登机缓冲。
4. **必须输出经验模块 experience**（每项 2~4 条简洁实用的中文短句）：
   - "highlights": 行程亮点（最值得体验的特色/景观/美食）
   - "warnings": 提醒与避坑（预约要求、营业时间、天气装备、交通/排队坑）
   - "tips": 游玩建议（动线窍门、带娃/省力建议、拍照或错峰时机）

请严格返回以下 JSON 格式之一（不要输出多余解释）：

若新建行程：
{
  "action": "create_trip",
  "reply": "简明中文说明规划思路（2-4句）",
  "experience": {
    "highlights": ["亮点1", "亮点2"],
    "warnings": ["提醒1", "提醒2"],
    "tips": ["建议1", "建议2"]
  },
  "trip": {
    "title": "标题",
    "subtitle": "一句话简介",
    "region": "目的地城市",
    "startDate": "YYYY-MM-DD",
    "days": 4,
    "currency": "JPY",
    "stops": [
      { "placeRef": "P1", "title": "地点名（无placeRef时必填）", "category": "sight", "dayIndex": 0, "startTime": "09:30", "durationMinutes": 90, "notes": "推荐理由与要点" }
    ]
  }
}

若调整现有行程（支持新增/修改/移动/删除）：
{
  "action": "update_trip",
  "reply": "简明中文说明调整思路（2-4句）",
  "experience": {
    "highlights": ["亮点1", "亮点2"],
    "warnings": ["提醒1", "提醒2"],
    "tips": ["建议1", "建议2"]
  },
  "changes": [
    { "type": "add_stop", "placeRef": "P1", "dayIndex": 1, "startTime": "12:00", "durationMinutes": 75, "notes": "推荐理由" },
    { "type": "update_stop", "stopId": "已有stop的id", "title": "可选新标题", "startTime": "14:00", "endTime": "15:30", "durationMinutes": 90, "notes": "新备注", "assignees": ["名字"] },
    { "type": "move_stop", "stopId": "已有stop的id", "targetDayIndex": 2, "startTime": "15:00" },
    { "type": "remove_stop", "stopId": "已有stop的id" }
  ]
}

若仅回答问题无需改动：
{
  "action": "none",
  "reply": "中文回复",
  "experience": {
    "highlights": ["亮点1"],
    "warnings": ["提醒1"],
    "tips": ["建议1"]
  }
}`

  const stage2Raw = await callLlmViaWorker(
    [
      { role: 'system', content: stage2Sys },
      {
        role: 'user',
        content: JSON.stringify({
          userRequest: userPrompt,
          preferredMode,
          currentTrip:
            compactStops.length > 0
              ? {
                  title: activeTrip.title,
                  region: activeTrip.region,
                  startDate: activeTrip.startDate,
                  days: activeTrip.days,
                  stops: compactStops,
                }
              : {
                  region: activeTrip.region,
                  startDate: activeTrip.startDate,
                  days: activeTrip.days,
                },
          verifiedPlaces: placeCatalog,
        }),
      },
    ],
    {
      json: true,
      temperature: 0.35,
      maxTokens: effectiveIntent === 'create_trip' || isLongPrompt ? 3800 : 2800,
      onRetry: retryNotice,
    },
  )

  const parsed = safeParseJson<{
    action?: 'create_trip' | 'update_trip' | 'none'
    reply?: string
    experience?: AiExperience
    trip?: {
      title?: string
      subtitle?: string
      region?: string
      startDate?: string
      days?: number
      currency?: string
      stops?: {
        placeRef?: string
        title?: string
        category?: PlaceCategory
        dayIndex: number | string
        startTime?: string
        durationMinutes?: number | string
        notes?: string
      }[]
    }
    changes?: {
      type: 'add_stop' | 'update_stop' | 'move_stop' | 'remove_stop'
      placeRef?: string
      stopId?: string
      title?: string
      subtitle?: string
      dayIndex?: number | string
      targetDayIndex?: number | string
      startTime?: string
      endTime?: string
      durationMinutes?: number | string
      notes?: string
      category?: PlaceCategory
      status?: TravelStop['status']
      assignees?: string[]
    }[]
  }>(stage2Raw)

  if (!parsed) {
    if (stage2Raw.trim()) {
      return {
        reply: stage2Raw.trim(),
        action: 'none',
        searchedPlacesCount: verifiedPlaces.length,
      }
    }
    // Retry once in natural-language advisory mode (no json_object constraint)
    onProgress?.('小狸正在为你整理贴心建议…')
    const adviceRaw = await callLlmViaWorker(
      [
        {
          role: 'system',
          content:
            '你是海狸旅行的贴心旅行规划师「小狸」。请直接用清晰、友好、分段简洁的中文回答用户问题，并结合当前行程给出可执行建议（如换酒店行李寄存、孩子休息节奏、交通衔接、用餐安排等）。不需要输出 JSON。',
        },
        {
          role: 'user',
          content: JSON.stringify({
            userRequest: userPrompt,
            currentTrip: {
              title: activeTrip.title,
              region: activeTrip.region,
              startDate: activeTrip.startDate,
              days: activeTrip.days,
              stops: compactStops,
            },
          }),
        },
      ],
      { json: false, temperature: 0.5, maxTokens: 2000 },
    )
    return {
      reply:
        adviceRaw.trim() ||
        '当前模型返回了空内容，建议到「设置 → AI 模型配置」切换其他模型（如 gpt-4o / claude-sonnet / gemini）后重试。',
      action: 'none',
      searchedPlacesCount: verifiedPlaces.length,
    }
  }

  const resolvePlace = (ref?: string, titleHint?: string): ExplorePlace | undefined => {
    if (ref) {
      const direct = placeMap.get(ref.trim()) || placeMap.get(ref.trim().toUpperCase())
      if (direct) return direct
    }
    if (titleHint) {
      const norm = titleHint.trim().toLowerCase()
      return verifiedPlaces.find(
        (p) => p.title.toLowerCase() === norm || p.title.toLowerCase().includes(norm),
      )
    }
    return undefined
  }

  const resolveStop = (stopId?: string, titleHint?: string): TravelStop | undefined => {
    if (stopId) {
      const id = stopId.trim()
      const exact = activeTrip.stops.find((s) => s.id === id)
      if (exact) return exact
    }
    if (titleHint) {
      const norm = titleHint.trim().toLowerCase()
      return (
        activeTrip.stops.find((s) => s.title.toLowerCase() === norm) ||
        activeTrip.stops.find((s) => s.title.toLowerCase().includes(norm))
      )
    }
    // Sometimes models accidentally put the stop title inside stopId
    if (stopId) {
      const norm = stopId.trim().toLowerCase()
      return activeTrip.stops.find(
        (s) => s.title.toLowerCase() === norm || s.title.toLowerCase().includes(norm),
      )
    }
    return undefined
  }

  const parseDayIdx = (val: number | string | undefined, fallback: number): number => {
    if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val)
    if (typeof val === 'string' && val.trim() !== '') {
      const n = Number(val.trim().replace(/^d/i, ''))
      if (Number.isFinite(n)) return Math.trunc(n)
    }
    return fallback
  }

  const normalizeExperience = (exp?: AiExperience): AiExperience | undefined => {
    if (!exp || typeof exp !== 'object') return undefined
    const clean = (arr?: unknown) =>
      Array.isArray(arr)
        ? arr
            .map((x) => (typeof x === 'string' ? x.trim() : ''))
            .filter(Boolean)
            .slice(0, 5)
        : []
    const highlights = clean(exp.highlights)
    const warnings = clean(exp.warnings)
    const tips = clean(exp.tips)
    if (!highlights.length && !warnings.length && !tips.length) return undefined
    return { highlights, warnings, tips }
  }
  const experience = normalizeExperience(parsed.experience)

  // ── Stage 4: Resolve every placeRef (or fallback-geocode title) to real coordinates ──
  if (parsed.action === 'create_trip' && parsed.trip) {
    const rawStops = parsed.trip.stops || []
    const regionHint = parsed.trip.region || activeTrip.region || ''
    const gKey = loadGoogleMapsApiKey()
    let extraGeocoded = 0
    const resolvedStops: TravelStop[] = []

    for (let idx = 0; idx < rawStops.length; idx++) {
      const s = rawStops[idx]
      let real = resolvePlace(s.placeRef, s.title)
      if (!real && s.title && extraGeocoded < 8) {
        extraGeocoded++
        onProgress?.(`正在定位「${s.title}」…`)
        const q = regionHint && !s.title.includes(regionHint) ? `${regionHint} ${s.title}` : s.title
        real = await withTimeout(
          (async (): Promise<ExplorePlace | undefined> => {
            try {
              if (gKey) {
                const g = await searchGooglePlacesLive(q, undefined, undefined, gKey, 0)
                if (g.length > 0) return g[0]
              }
              const n = await searchGeocodeNominatim(q)
              if (n.length > 0) {
                return {
                  id: `osm-fill-${Date.now()}-${idx}`,
                  title: s.title || n[0].title,
                  subtitle: n[0].subtitle,
                  category: s.category || 'sight',
                  lat: n[0].lat,
                  lng: n[0].lng,
                  address: n[0].subtitle,
                  audiences: ['solo', 'couple'],
                  notes: s.notes || '',
                  source: 'osm_live',
                }
              }
            } catch {
              return undefined
            }
            return undefined
          })(),
          5000,
          undefined,
        )
      }
      if (!real) continue
      resolvedStops.push({
        id: `ai-${Date.now().toString(36)}-${idx}`,
        dayIndex: Math.max(0, parseDayIdx(s.dayIndex, 0)),
        order: idx,
        title: s.title || real.title,
        subtitle: real.subtitle,
        category: s.category || real.category,
        status: 'planned',
        lat: real.lat,
        lng: real.lng,
        address: real.address,
        startTime: s.startTime || '10:00',
        durationMinutes: Number(s.durationMinutes) || 90,
        notes: s.notes || real.notes,
        source: real.source === 'osm_live' ? 'manual' : 'google_maps',
      })
    }
    const maxDayIdx = resolvedStops.reduce((m, st) => Math.max(m, st.dayIndex), 0)
    const newTrip: Trip = {
      id: `trip-ai-${Date.now().toString(36)}`,
      title: parsed.trip.title || '小狸定制行程',
      subtitle: parsed.trip.subtitle || '基于实时地图数据生成的定制路线。',
      region: parsed.trip.region || activeTrip.region,
      startDate: parsed.trip.startDate || activeTrip.startDate,
      days: Math.max(1, Math.min(30, Math.max(Number(parsed.trip.days) || 4, maxDayIdx + 1))),
      currency: parsed.trip.currency || activeTrip.currency || 'CNY',
      travelers: activeTrip.travelers || 2,
      coverImage: './images/paris-cover.jpg',
      tags: ['AI 规划'],
      stops: resolvedStops,
      updatedAt: new Date().toISOString(),
    }
    return {
      reply: parsed.reply || `已为你规划好「${newTrip.title}」，共 ${resolvedStops.length} 个真实地点。`,
      action: 'create_trip',
      searchedPlacesCount: verifiedPlaces.length + extraGeocoded,
      experience,
      newTrip,
    }
  }

  if (parsed.action === 'update_trip' && Array.isArray(parsed.changes)) {
    const resolvedChanges: AiPlanChange[] = []
    for (const ch of parsed.changes) {
      if (ch.type === 'add_stop') {
        const real = resolvePlace(ch.placeRef, ch.title)
        if (!real) continue
        resolvedChanges.push({
          type: 'add_stop',
          dayIndex: parseDayIdx(ch.dayIndex, -1),
          startTime: ch.startTime || '12:00',
          durationMinutes: Number(ch.durationMinutes) || 75,
          notes: ch.notes,
          place: real,
        })
      } else if (ch.type === 'update_stop') {
        const existing = resolveStop(ch.stopId, ch.title)
        if (!existing) continue
        const patch: Partial<TravelStop> = {}
        const summaryParts: string[] = []
        if (ch.startTime && ch.startTime !== existing.startTime) {
          patch.startTime = ch.startTime
          summaryParts.push(`时间 ${ch.startTime}`)
        }
        if (ch.endTime !== undefined && ch.endTime !== existing.endTime) {
          patch.endTime = ch.endTime
          summaryParts.push(`结束 ${ch.endTime}`)
        }
        if (ch.durationMinutes !== undefined && Number(ch.durationMinutes) > 0) {
          patch.durationMinutes = Number(ch.durationMinutes)
          summaryParts.push(`${patch.durationMinutes}分钟`)
        }
        if (ch.notes !== undefined) {
          patch.notes = ch.notes
          summaryParts.push('更新备注')
        }
        if (ch.title && ch.title !== existing.title) {
          patch.title = ch.title
          summaryParts.push(`改名 ${ch.title}`)
        }
        if (ch.subtitle !== undefined) patch.subtitle = ch.subtitle
        if (ch.category) patch.category = ch.category
        if (ch.status) patch.status = ch.status
        if (Array.isArray(ch.assignees)) {
          patch.assignees = ch.assignees
          summaryParts.push(`负责人 ${ch.assignees.join('·')}`)
        }
        if (Object.keys(patch).length === 0) continue
        resolvedChanges.push({
          type: 'update_stop',
          stopId: existing.id,
          title: existing.title,
          patch,
          summary: summaryParts.join(' · ') || '更新详情',
        })
      } else if (ch.type === 'move_stop') {
        const existing = resolveStop(ch.stopId, ch.title)
        if (!existing) continue
        const targetRaw = ch.targetDayIndex !== undefined ? ch.targetDayIndex : ch.dayIndex
        resolvedChanges.push({
          type: 'move_stop',
          stopId: existing.id,
          title: existing.title,
          targetDayIndex: parseDayIdx(targetRaw, existing.dayIndex),
          startTime: ch.startTime,
        })
      } else if (ch.type === 'remove_stop') {
        const existing = resolveStop(ch.stopId, ch.title)
        if (!existing) continue
        resolvedChanges.push({
          type: 'remove_stop',
          stopId: existing.id,
          title: existing.title,
        })
      }
    }
    return {
      reply: parsed.reply || '小狸已生成行程调整建议，确认后即可应用。',
      action: resolvedChanges.length > 0 ? 'update_trip' : 'none',
      searchedPlacesCount: verifiedPlaces.length,
      experience,
      changes: resolvedChanges,
    }
  }

  return {
    reply: parsed.reply || '已完成分析。',
    action: 'none',
    searchedPlacesCount: verifiedPlaces.length,
    experience,
  }
}
