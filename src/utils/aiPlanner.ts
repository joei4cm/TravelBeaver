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

async function callLlmViaWorker(
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[],
  options?: { json?: boolean; temperature?: number; maxTokens?: number },
): Promise<string> {
  const token = getAuthToken()
  if (!API_BASE || !token) {
    throw new Error('请先使用 Google 或 GitHub 登录后再召唤小狸')
  }

  const body: Record<string, unknown> = {
    messages,
    temperature: options?.temperature ?? 0.35,
    maxTokens: options?.maxTokens ?? 2400,
  }
  if (options?.json) body.responseFormat = 'json_object'

  const res = await fetch(`${API_BASE}/api/ai/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data?.error || `模型代理请求失败 (${res.status})`)
  }
  return String(data?.content || '')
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

export interface AiPlanResult {
  reply: string
  action: 'create_trip' | 'update_trip' | 'none'
  searchedPlacesCount: number
  newTrip?: Trip
  changes?: AiPlanChange[]
}

export async function runGroundedAiPlanner(
  userPrompt: string,
  activeTrip: Trip,
  onProgress?: (stage: string) => void,
): Promise<AiPlanResult> {
  // ── Stage 1: Ask LLM what real-world places/queries to search ──
  onProgress?.('正在理解需求并规划实时检索词…')
  const stage1Sys = `你是海狸旅行的规划助手。请分析用户请求并返回 JSON：
{
  "intent": "create_trip" | "update_trip" | "answer",
  "searchQueries": ["关键词1", "关键词2", ...]
}
规则：
1. 如果用户想新建行程，intent 为 "create_trip"，给出 3~6 个具体城市+地标/美食/景点搜索词（如 "东京 浅草寺"、"东京 咖啡"）。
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
    { json: true, temperature: 0.2, maxTokens: 400 },
  )

  const planMeta = safeParseJson<{
    intent?: 'create_trip' | 'update_trip' | 'answer'
    searchQueries?: string[]
  }>(stage1Raw) || { intent: 'update_trip', searchQueries: [] }

  // ── Stage 2: Execute live Google Places (fallback: Nominatim) searches ──
  const queries = (planMeta.searchQueries || []).filter(Boolean).slice(0, 6)
  const verifiedPlaces: ExplorePlace[] = []
  const seenKey = new Set<string>()

  if (queries.length > 0) {
    onProgress?.(`正在联网检索真实地点（${queries.length} 组）…`)
    const gKey = loadGoogleMapsApiKey()
    const results = await Promise.all(
      queries.map(async (q) => {
        if (gKey) {
          const g = await searchGooglePlacesLive(q, undefined, undefined, gKey, 0)
          if (g.length > 0) return g.slice(0, 4)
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
      }),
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

  // Build indexed reference map so LLM can ONLY pick verified real places (never hallucinate coords!)
  const placeMap = new Map<string, ExplorePlace>()
  const placeCatalog = verifiedPlaces.slice(0, 20).map((p, idx) => {
    const ref = `P${idx + 1}`
    placeMap.set(ref, p)
    return {
      ref,
      title: p.title,
      category: p.category,
      rating: p.rating,
      address: p.address,
    }
  })

  const compactStops = activeTrip.stops.map((s) => ({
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
    notes: s.notes ? s.notes.slice(0, 120) : undefined,
    assignees: s.assignees,
    lat: Number(s.lat.toFixed(4)),
    lng: Number(s.lng.toFixed(4)),
  }))

  // ── Stage 3: Ask LLM to produce structured grounded action plan ──
  onProgress?.('正在结合真实地点与坐标编排方案…')
  const stage2Sys = `你是海狸旅行的资深行程规划师「小狸」。
新增地点时，你必须**只使用**提供的真实地点清单（ref 如 "P1"），严禁编造经纬度或不存在的店铺。
修改/移动/删除已有日程时，请准确引用 currentTrip.stops 里的 id（0-based 的 dayIndex：第1天为0，第2天为1，想去清单为-1）。
请严格返回以下 JSON 格式之一：

若新建行程：
{
  "action": "create_trip",
  "reply": "简明中文说明你的规划思路（2-4句）",
  "trip": {
    "title": "标题",
    "subtitle": "一句话简介",
    "region": "目的地城市",
    "startDate": "YYYY-MM-DD",
    "days": 4,
    "currency": "JPY",
    "stops": [
      { "placeRef": "P1", "dayIndex": 0, "startTime": "09:30", "durationMinutes": 90, "notes": "推荐理由" }
    ]
  }
}

若调整现有行程（支持新增/修改/移动/删除）：
{
  "action": "update_trip",
  "reply": "简明中文说明做了哪些调整（2-4句）",
  "changes": [
    { "type": "add_stop", "placeRef": "P1", "dayIndex": 1, "startTime": "12:00", "durationMinutes": 75, "notes": "推荐理由" },
    { "type": "update_stop", "stopId": "已有stop的id", "title": "可选新标题", "startTime": "14:00", "endTime": "15:30", "durationMinutes": 90, "notes": "新备注", "assignees": ["名字"] },
    { "type": "move_stop", "stopId": "已有stop的id", "targetDayIndex": 2, "startTime": "15:00" },
    { "type": "remove_stop", "stopId": "已有stop的id" }
  ]
}

若仅回答问题无需改动：
{ "action": "none", "reply": "中文回复" }`

  const stage2Raw = await callLlmViaWorker(
    [
      { role: 'system', content: stage2Sys },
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
          verifiedPlaces: placeCatalog,
        }),
      },
    ],
    { json: true, temperature: 0.35, maxTokens: 2600 },
  )

  const parsed = safeParseJson<{
    action?: 'create_trip' | 'update_trip' | 'none'
    reply?: string
    trip?: {
      title?: string
      subtitle?: string
      region?: string
      startDate?: string
      days?: number
      currency?: string
      stops?: {
        placeRef: string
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

  // ── Stage 4: Resolve every placeRef back to real verified Google Places / OSM coords ──
  if (parsed.action === 'create_trip' && parsed.trip) {
    const resolvedStops: TravelStop[] = []
    ;(parsed.trip.stops || []).forEach((s, idx) => {
      const real = resolvePlace(s.placeRef)
      if (!real) return
      resolvedStops.push({
        id: `ai-${Date.now().toString(36)}-${idx}`,
        dayIndex: Math.max(0, parseDayIdx(s.dayIndex, 0)),
        order: idx,
        title: real.title,
        subtitle: real.subtitle,
        category: real.category,
        status: 'planned',
        lat: real.lat,
        lng: real.lng,
        address: real.address,
        startTime: s.startTime || '10:00',
        durationMinutes: Number(s.durationMinutes) || 90,
        notes: s.notes || real.notes,
        source: 'google_maps',
      })
    })
    const newTrip: Trip = {
      id: `trip-ai-${Date.now().toString(36)}`,
      title: parsed.trip.title || '小狸定制行程',
      subtitle: parsed.trip.subtitle || '基于实时地图数据生成的定制路线。',
      region: parsed.trip.region || activeTrip.region,
      startDate: parsed.trip.startDate || activeTrip.startDate,
      days: Math.max(1, Math.min(30, Number(parsed.trip.days) || 4)),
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
      searchedPlacesCount: verifiedPlaces.length,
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
      changes: resolvedChanges,
    }
  }

  return {
    reply: parsed.reply || '已完成分析。',
    action: 'none',
    searchedPlacesCount: verifiedPlaces.length,
  }
}
