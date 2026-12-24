/**
 * 海狸旅行 TravelBeaver — Cloudflare Worker Backend
 * Full-stack serverless API:
 *   - Real GitHub OAuth 2.0 (/auth/github/login & /auth/github/callback)
 *   - Real Google OAuth 2.0 (/auth/google/login & /auth/google/callback)
 *   - HMAC-SHA256 signed session tokens (/api/me)
 *   - Cloudflare D1 database: trips, multi-user roles (owner/editor/viewer), share links
 *   - Cloudflare R2 object storage: shared cloud photos across devices & collaborators
 */

const corsHeaders = (origin) => ({
  'Access-Control-Allow-Origin': origin || '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
})

const jsonResponse = (data, origin, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(origin),
    },
  })

function base64UrlEncode(str) {
  return btoa(unescape(encodeURIComponent(str)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function base64UrlDecode(b64) {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)
  return decodeURIComponent(escape(atob(padded)))
}

function randomToken(bytes = 18) {
  const arr = new Uint8Array(bytes)
  crypto.getRandomValues(arr)
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('')
}

function dataUrlToUint8Array(dataUrl) {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
  if (!match) return null
  const mimeType = match[1]
  const raw = atob(match[2])
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return { mimeType, bytes }
}

function bytesToBase64(bytes) {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

function base64ToBytes(b64) {
  const raw = atob(b64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

async function deriveAesKey(secret) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

async function encryptText(plainText, secret) {
  const key = await deriveAesKey(secret)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plainText),
  )
  return `enc:v1:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipher))}`
}

async function decryptText(stored, secret) {
  if (!stored || !stored.startsWith('enc:v1:')) return stored
  const parts = stored.split(':')
  const iv = base64ToBytes(parts[2])
  const cipher = base64ToBytes(parts[3])
  const key = await deriveAesKey(secret)
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher)
  return new TextDecoder().decode(plain)
}

async function encryptBytes(bytes, secret) {
  const key = await deriveAesKey(secret)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)
  return { cipher: new Uint8Array(cipher), ivB64: bytesToBase64(iv) }
}

async function decryptBytes(cipherBuffer, ivB64, secret) {
  const key = await deriveAesKey(secret)
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(ivB64) },
    key,
    cipherBuffer,
  )
  return new Uint8Array(plain)
}

// ─── OpenCode-aligned GitHub Copilot & models.dev Helpers ──────────
const COPILOT_CLIENT_ID = 'Ov23li8tweQw6odWQebz'
const COPILOT_HEADERS = {
  'Editor-Version': 'TravelBeaver/1.0',
  'Editor-Plugin-Version': 'copilot-chat/0.26.7',
  'Copilot-Integration-Id': 'vscode-chat',
  'User-Agent': 'GitHubCopilotChat/0.26.7',
  'Openai-Intent': 'conversation-panel',
  'X-Initiator': 'user',
}

const copilotSessionCache = new Map() // githubToken -> { token, apiBase, expiresAt }
let modelsCatalogCache = { data: null, expiresAt: 0 }

const FEATURED_PROVIDER_IDS = [
  'github-copilot',
  'openai',
  'anthropic',
  'google',
  'deepseek',
  'openrouter',
  'moonshotai',
  'alibaba',
  'zhipuai',
  'siliconflow',
  'xai',
  'groq',
  'mistral',
]

const FALLBACK_API_URLS = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta/openai',
  'github-copilot': 'https://api.githubcopilot.com',
}

async function exchangeCopilotSessionToken(githubToken) {
  const nowSec = Math.floor(Date.now() / 1000)
  const cached = copilotSessionCache.get(githubToken)
  if (cached && cached.expiresAt - 120 > nowSec) {
    return cached
  }
  const res = await fetch('https://api.github.com/copilot_internal/v2/token', {
    headers: {
      Authorization: `token ${githubToken}`,
      Accept: 'application/json',
      'User-Agent': 'GitHubCopilotChat/0.26.7',
      'Editor-Version': 'TravelBeaver/1.0',
      'Editor-Plugin-Version': 'copilot-chat/0.26.7',
    },
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Copilot 授权令牌换取失败 (${res.status})：${errText.slice(0, 120)}`)
  }
  const data = await res.json()
  if (!data?.token) throw new Error('该 GitHub 账号暂未开通 Copilot 对话权限')
  const entry = {
    token: data.token,
    apiBase: (data.endpoints?.api || 'https://api.githubcopilot.com').replace(/\/+$/, ''),
    expiresAt: Number(data.expires_at) || nowSec + 1500,
  }
  copilotSessionCache.set(githubToken, entry)
  return entry
}

async function fetchSlimModelsCatalog() {
  if (modelsCatalogCache.data && Date.now() < modelsCatalogCache.expiresAt) {
    return modelsCatalogCache.data
  }
  const res = await fetch('https://models.dev/api.json', {
    headers: { Accept: 'application/json', 'User-Agent': 'TravelBeaver/1.0' },
  })
  if (!res.ok) {
    throw new Error(`拉取 models.dev 目录失败 (${res.status})`)
  }
  const raw = await res.json()
  const providers = []
  for (const [id, p] of Object.entries(raw || {})) {
    if (!p || typeof p !== 'object') continue
    const api = p.api || FALLBACK_API_URLS[id] || ''
    const npm = p.npm || '@ai-sdk/openai-compatible'
    const modelsObj = p.models && typeof p.models === 'object' ? p.models : {}
    const models = Object.values(modelsObj)
      .filter((m) => m && m.id && m.status !== 'deprecated')
      .map((m) => ({
        id: m.id,
        name: m.name || m.id,
        reasoning: Boolean(m.reasoning),
        toolCall: Boolean(m.tool_call),
        structuredOutput: Boolean(m.structured_output),
        contextLimit: m.limit?.context || 0,
        costInput: typeof m.cost?.input === 'number' ? m.cost.input : null,
        costOutput: typeof m.cost?.output === 'number' ? m.cost.output : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
    if (!models.length) continue
    providers.push({
      id,
      name: p.name || id,
      api,
      npm,
      env: Array.isArray(p.env) ? p.env : [],
      authMode: id === 'github-copilot' ? 'copilot_device' : 'api_key',
      featured: FEATURED_PROVIDER_IDS.includes(id),
      models,
    })
  }
  providers.sort((a, b) => {
    const ai = FEATURED_PROVIDER_IDS.indexOf(a.id)
    const bi = FEATURED_PROVIDER_IDS.indexOf(b.id)
    if (ai !== -1 && bi !== -1) return ai - bi
    if (ai !== -1) return -1
    if (bi !== -1) return 1
    return a.name.localeCompare(b.name)
  })
  const result = {
    updatedAt: new Date().toISOString(),
    source: 'https://models.dev/api.json',
    providers,
  }
  modelsCatalogCache = { data: result, expiresAt: Date.now() + 60 * 60 * 1000 }
  return result
}

async function signToken(payload, secret) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const body = base64UrlEncode(JSON.stringify(payload))
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(body))
  const sig = btoa(String.fromCharCode(...new Uint8Array(sigBuf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `${body}.${sig}`
}

async function verifyToken(token, secret) {
  if (!token || !token.includes('.')) return null
  const [body, sig] = token.split('.')
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const padded = sig.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((sig.length + 3) % 4)
  const sigBytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
  const ok = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(body))
  if (!ok) return null
  try {
    const payload = JSON.parse(base64UrlDecode(body))
    if (payload.exp && Date.now() > payload.exp) return null
    return payload
  } catch {
    return null
  }
}

async function getMemberRole(db, tripId, userId) {
  const row = await db
    .prepare('SELECT role FROM trip_members WHERE trip_id = ? AND user_id = ?')
    .bind(tripId, userId)
    .first()
  return row?.role || null
}

function formatPhotoRow(row, workerOrigin) {
  return {
    id: row.id,
    tripId: row.trip_id,
    dayIndex: row.day_index,
    stopId: row.stop_id || undefined,
    caption: row.caption,
    mood: row.mood || undefined,
    takenAt: row.taken_at,
    url: `${workerOrigin}/api/photos/${encodeURIComponent(row.r2_key)}`,
    thumbUrl: `${workerOrigin}/api/photos/${encodeURIComponent(row.r2_key)}`,
    width: row.width || undefined,
    height: row.height || undefined,
    uploadedBy: row.uploaded_by,
    uploaderName: row.uploader_name || undefined,
    isCloud: true,
    isBuiltIn: false,
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const allowedOrigin = env.ALLOWED_ORIGIN || 'https://travelbeaver.kem.dev'
    const frontendUrl = env.FRONTEND_URL || 'https://travelbeaver.kem.dev/'
    const sessionSecret = env.SESSION_SECRET || 'please-set-SESSION_SECRET-in-cloudflare'
    const encKey = env.DATA_ENCRYPTION_KEY || sessionSecret

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(allowedOrigin) })
    }

    // ─── Health check ───────────────────────────────────────────────
    if (url.pathname === '/' || url.pathname === '/health') {
      return jsonResponse(
        {
          ok: true,
          service: 'TravelBeaver Cloudflare Worker',
          features: {
            d1: Boolean(env.DB),
            r2: Boolean(env.PHOTOS),
            encryption: 'AES-256-GCM',
          },
        },
        allowedOrigin,
      )
    }

    // ─── GitHub OAuth ───────────────────────────────────────────────
    if (url.pathname === '/auth/github/login') {
      const ghClientId = env.GH_CLIENT_ID || env.GITHUB_CLIENT_ID
      if (!ghClientId) return new Response('Missing GH_CLIENT_ID', { status: 500 })
      const redirectUri = `${url.origin}/auth/github/callback`
      const target = new URL('https://github.com/login/oauth/authorize')
      target.searchParams.set('client_id', ghClientId)
      target.searchParams.set('redirect_uri', redirectUri)
      target.searchParams.set('scope', 'read:user user:email')
      return Response.redirect(target.toString(), 302)
    }

    if (url.pathname === '/auth/github/callback') {
      const code = url.searchParams.get('code')
      if (!code) return new Response('Missing code', { status: 400 })
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: env.GH_CLIENT_ID || env.GITHUB_CLIENT_ID,
          client_secret: env.GH_CLIENT_SECRET || env.GITHUB_CLIENT_SECRET,
          code,
        }),
      })
      const tokenData = await tokenRes.json()
      if (!tokenData.access_token) {
        return new Response(`GitHub token exchange failed: ${JSON.stringify(tokenData)}`, { status: 400 })
      }
      const ghUserRes = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          'User-Agent': 'TravelBeaver-Worker',
        },
      })
      const ghUser = await ghUserRes.json()
      const user = {
        id: `github:${ghUser.login}`,
        provider: 'github',
        name: ghUser.name || ghUser.login,
        handle: `@${ghUser.login}`,
        email: ghUser.email || `${ghUser.login}@users.noreply.github.com`,
        avatarUrl: ghUser.avatar_url || '',
        mode: 'oauth',
        exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      }
      const session = await signToken(user, sessionSecret)
      return Response.redirect(`${frontendUrl}#auth_token=${encodeURIComponent(session)}`, 302)
    }

    // ─── Google OAuth ───────────────────────────────────────────────
    if (url.pathname === '/auth/google/login') {
      if (!env.GOOGLE_CLIENT_ID) return new Response('Missing GOOGLE_CLIENT_ID', { status: 500 })
      const redirectUri = `${url.origin}/auth/google/callback`
      const target = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      target.searchParams.set('client_id', env.GOOGLE_CLIENT_ID)
      target.searchParams.set('redirect_uri', redirectUri)
      target.searchParams.set('response_type', 'code')
      target.searchParams.set('scope', 'openid email profile')
      target.searchParams.set('prompt', 'select_account')
      return Response.redirect(target.toString(), 302)
    }

    if (url.pathname === '/auth/google/callback') {
      const code = url.searchParams.get('code')
      if (!code) return new Response('Missing code', { status: 400 })
      const redirectUri = `${url.origin}/auth/google/callback`
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          code,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri,
        }),
      })
      const tokenData = await tokenRes.json()
      if (!tokenData.id_token) {
        return new Response(`Google token exchange failed: ${JSON.stringify(tokenData)}`, { status: 400 })
      }
      const payload = JSON.parse(base64UrlDecode(tokenData.id_token.split('.')[1]))
      const user = {
        id: `google:${payload.sub || payload.email}`,
        provider: 'google',
        name: payload.name || payload.email.split('@')[0],
        handle: payload.email,
        email: payload.email,
        avatarUrl: payload.picture || '',
        mode: 'oauth',
        exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      }
      const session = await signToken(user, sessionSecret)
      const isApp = url.searchParams.get('state') === 'app'
      return Response.redirect(
        isApp
          ? `travelbeaver://auth?token=${encodeURIComponent(session)}`
          : `${frontendUrl}#auth_token=${encodeURIComponent(session)}`,
        302,
      )
    }

    // ─── Public R2 Photo Serving (AES-256-GCM decrypted on read) ────
    const photoGetMatch = url.pathname.match(/^\/api\/photos\/(.+)$/)
    if (photoGetMatch && request.method === 'GET') {
      if (!env.PHOTOS) return jsonResponse({ error: 'R2 binding PHOTOS not configured' }, allowedOrigin, 501)
      const r2Key = decodeURIComponent(photoGetMatch[1])
      const obj = await env.PHOTOS.get(r2Key)
      if (!obj) return new Response('Not Found', { status: 404, headers: corsHeaders(allowedOrigin) })
      const headers = new Headers(corsHeaders(allowedOrigin))
      headers.set('Content-Type', obj.httpMetadata?.contentType || 'image/jpeg')
      headers.set('Cache-Control', 'public, max-age=31536000, immutable')

      if (obj.customMetadata?.encrypted === 'aes-gcm-v1' && obj.customMetadata?.iv) {
        const cipherBuf = await obj.arrayBuffer()
        const plainBytes = await decryptBytes(cipherBuf, obj.customMetadata.iv, encKey)
        return new Response(plainBytes, { headers })
      }
      return new Response(obj.body, { headers })
    }

    // ─── Public Shared Trip Preview (GET /api/shared/:token) ────────
    const sharedGetMatch = url.pathname.match(/^\/api\/shared\/([^/]+)$/)
    if (sharedGetMatch && request.method === 'GET') {
      if (!env.DB) return jsonResponse({ error: 'D1 not configured' }, allowedOrigin, 501)
      const token = sharedGetMatch[1]
      const link = await env.DB
        .prepare('SELECT trip_id, role FROM share_links WHERE token = ?')
        .bind(token)
        .first()
      if (!link) return jsonResponse({ error: '分享链接无效或已失效' }, allowedOrigin, 404)

      const tripRow = await env.DB
        .prepare('SELECT data_json, owner_name, owner_avatar, updated_at FROM trips WHERE id = ?')
        .bind(link.trip_id)
        .first()
      if (!tripRow) return jsonResponse({ error: '行程不存在' }, allowedOrigin, 404)

      const photoRows = await env.DB
        .prepare('SELECT * FROM photos WHERE trip_id = ? ORDER BY created_at DESC')
        .bind(link.trip_id)
        .all()

      const decryptedTrip = JSON.parse(await decryptText(tripRow.data_json, encKey))
      return jsonResponse(
        {
          role: link.role,
          trip: {
            ...decryptedTrip,
            updatedAt: tripRow.updated_at,
          },
          ownerName: tripRow.owner_name,
          photos: (photoRows.results || []).map((r) => formatPhotoRow(r, url.origin)),
        },
        allowedOrigin,
      )
    }

    // ─── Authenticated API Guard ────────────────────────────────────
    const authHeader = request.headers.get('Authorization') || ''
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    const currentUser = await verifyToken(bearer, sessionSecret)

    if (url.pathname === '/api/me') {
      if (!currentUser) return jsonResponse({ error: 'Unauthorized' }, allowedOrigin, 401)
      return jsonResponse(
        { user: currentUser, features: { d1: Boolean(env.DB), r2: Boolean(env.PHOTOS) } },
        allowedOrigin,
      )
    }

    // ─── models.dev Live Catalog (GET /api/ai/catalog) ──────────────
    if (url.pathname === '/api/ai/catalog' && request.method === 'GET') {
      if (!currentUser) {
        return jsonResponse({ error: '请先登录' }, allowedOrigin, 401)
      }
      try {
        const catalog = await fetchSlimModelsCatalog()
        return jsonResponse(catalog, allowedOrigin)
      } catch (err) {
        return jsonResponse({ error: err?.message || '无法拉取 models.dev 目录' }, allowedOrigin, 502)
      }
    }

    // ─── Real-time Flight Status Proxy (GET /api/flight/status) ─────
    if (url.pathname === '/api/flight/status' && request.method === 'GET') {
      if (!currentUser) {
        return jsonResponse({ error: '请先登录' }, allowedOrigin, 401)
      }
      const rawCode = (url.searchParams.get('code') || '').trim().toUpperCase().replace(/\s+/g, '')
      const dateParam = (url.searchParams.get('date') || '').trim()
      if (!/^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(rawCode)) {
        return jsonResponse({ error: '请输入有效航班号（例如 NH968、MU575）' }, allowedOrigin, 400)
      }

      const trackers = {
        flightradar24: `https://www.flightradar24.com/data/flights/${rawCode.toLowerCase()}`,
        flightaware: `https://www.flightaware.com/live/flight/${rawCode}`,
        google: `https://www.google.com/search?q=${encodeURIComponent(`${rawCode} flight status`)}`,
      }

      const avKey = env.AVIATIONSTACK_API_KEY || ''
      const alKey = env.AIRLABS_API_KEY || ''

      if (!avKey && !alKey) {
        return jsonResponse(
          {
            configured: false,
            flightNumber: rawCode,
            message: '云端暂未配置航班 API Key（可在 GitHub Secrets 添加 AVIATIONSTACK_API_KEY 或 AIRLABS_API_KEY）',
            trackers,
          },
          allowedOrigin,
        )
      }

      try {
        if (avKey) {
          const params = new URLSearchParams({ access_key: avKey, flight_iata: rawCode, limit: '3' })
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) params.set('flight_date', dateParam)
          const r = await fetch(`http://api.aviationstack.com/v1/flights?${params.toString()}`)
          const data = await r.json()
          const f = data?.data?.[0]
          if (f) {
            const depDelay = Number(f.departure?.delay || 0)
            const arrDelay = Number(f.arrival?.delay || 0)
            const maxDelay = Math.max(depDelay, arrDelay, 0)
            let status = String(f.flight_status || 'unknown').toLowerCase()
            if (status === 'incident' || status === 'cancelled') status = 'cancelled'
            else if (status === 'diverted') status = 'diverted'
            else if (maxDelay >= 15 && status !== 'landed') status = 'delayed'
            else if (!['scheduled', 'active', 'landed', 'cancelled', 'diverted', 'delayed'].includes(status)) {
              status = 'unknown'
            }
            return jsonResponse(
              {
                configured: true,
                found: true,
                trackers,
                flight: {
                  flightNumber: f.flight?.iata || rawCode,
                  airline: f.airline?.name || undefined,
                  depAirport: f.departure?.airport || undefined,
                  depIata: f.departure?.iata || undefined,
                  depTerminal: f.departure?.terminal || undefined,
                  depGate: f.departure?.gate || undefined,
                  arrAirport: f.arrival?.airport || undefined,
                  arrIata: f.arrival?.iata || undefined,
                  arrTerminal: f.arrival?.terminal || undefined,
                  arrGate: f.arrival?.gate || undefined,
                  scheduledDep: f.departure?.scheduled || undefined,
                  estimatedDep: f.departure?.estimated || f.departure?.actual || undefined,
                  scheduledArr: f.arrival?.scheduled || undefined,
                  estimatedArr: f.arrival?.estimated || f.arrival?.actual || undefined,
                  status,
                  delayMinutes: maxDelay > 0 ? maxDelay : undefined,
                  lastCheckedAt: new Date().toISOString(),
                  source: 'aviationstack',
                },
              },
              allowedOrigin,
            )
          }
        }

        if (alKey) {
          const params = new URLSearchParams({ api_key: alKey, flight_iata: rawCode })
          const r = await fetch(`https://airlabs.co/api/v9/flight?${params.toString()}`)
          const data = await r.json()
          const f = data?.response
          if (f && (f.flight_iata || f.dep_iata)) {
            const delay = Math.max(Number(f.dep_delayed || 0), Number(f.arr_delayed || 0), Number(f.delayed || 0), 0)
            let status = String(f.status || 'unknown').toLowerCase()
            if (status === 'en-route') status = 'active'
            if (status === 'cancelled') status = 'cancelled'
            else if (status === 'diverted') status = 'diverted'
            else if (delay >= 15 && status !== 'landed') status = 'delayed'
            else if (!['scheduled', 'active', 'landed', 'cancelled', 'diverted', 'delayed'].includes(status)) {
              status = 'unknown'
            }
            return jsonResponse(
              {
                configured: true,
                found: true,
                trackers,
                flight: {
                  flightNumber: f.flight_iata || rawCode,
                  airline: f.airline_name || f.airline_iata || undefined,
                  depAirport: f.dep_name || undefined,
                  depIata: f.dep_iata || undefined,
                  depTerminal: f.dep_terminal || undefined,
                  depGate: f.dep_gate || undefined,
                  arrAirport: f.arr_name || undefined,
                  arrIata: f.arr_iata || undefined,
                  arrTerminal: f.arr_terminal || undefined,
                  arrGate: f.arr_gate || undefined,
                  scheduledDep: f.dep_time || undefined,
                  estimatedDep: f.dep_estimated || f.dep_actual || undefined,
                  scheduledArr: f.arr_time || undefined,
                  estimatedArr: f.arr_estimated || f.arr_actual || undefined,
                  status,
                  delayMinutes: delay > 0 ? delay : undefined,
                  lastCheckedAt: new Date().toISOString(),
                  source: 'airlabs',
                },
              },
              allowedOrigin,
            )
          }
        }

        return jsonResponse(
          {
            configured: true,
            found: false,
            flightNumber: rawCode,
            message: '暂未查到该航班实时记录（可能尚未进入当日执飞窗口，或航班号有误）',
            trackers,
          },
          allowedOrigin,
        )
      } catch (err) {
        return jsonResponse(
          {
            configured: true,
            found: false,
            flightNumber: rawCode,
            error: `查询航班服务失败：${err?.message || '网络异常'}`,
            trackers,
          },
          allowedOrigin,
          502,
        )
      }
    }

    // ─── GitHub Copilot OAuth Device Flow (OpenCode-aligned) ────────
    if (url.pathname === '/api/ai/copilot/device/start' && request.method === 'POST') {
      if (!currentUser) {
        return jsonResponse({ error: '请先登录' }, allowedOrigin, 401)
      }
      try {
        const ghRes = await fetch('https://github.com/login/device/code', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            client_id: COPILOT_CLIENT_ID,
            scope: 'read:user',
          }).toString(),
        })
        const data = await ghRes.json()
        if (!ghRes.ok || !data?.device_code) {
          return jsonResponse({ error: data?.error_description || '启动 GitHub 设备授权失败' }, allowedOrigin, 502)
        }
        return jsonResponse(
          {
            deviceCode: data.device_code,
            userCode: data.user_code,
            verificationUri: data.verification_uri || 'https://github.com/login/device',
            expiresIn: data.expires_in || 900,
            interval: data.interval || 5,
          },
          allowedOrigin,
        )
      } catch (err) {
        return jsonResponse({ error: err?.message || '网络异常' }, allowedOrigin, 502)
      }
    }

    if (url.pathname === '/api/ai/copilot/device/poll' && request.method === 'POST') {
      if (!currentUser || !env.DB) {
        return jsonResponse({ error: '请先登录' }, allowedOrigin, 401)
      }
      const body = await request.json().catch(() => ({}))
      const deviceCode = String(body?.deviceCode || '').trim()
      const selectedModel = String(body?.model || 'gpt-4o').trim()
      if (!deviceCode) {
        return jsonResponse({ error: '缺少 deviceCode' }, allowedOrigin, 400)
      }
      try {
        const pollRes = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            client_id: COPILOT_CLIENT_ID,
            device_code: deviceCode,
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          }).toString(),
        })
        const data = await pollRes.json()
        if (data?.error === 'authorization_pending') {
          return jsonResponse({ status: 'pending' }, allowedOrigin)
        }
        if (data?.error === 'slow_down') {
          return jsonResponse({ status: 'slow_down', interval: data.interval || 10 }, allowedOrigin)
        }
        if (data?.error) {
          return jsonResponse({ status: 'error', error: data.error_description || data.error }, allowedOrigin, 400)
        }
        if (!data?.access_token) {
          return jsonResponse({ status: 'pending' }, allowedOrigin)
        }

        // Verify Copilot entitlement immediately via token exchange (same as OpenCode)
        const session = await exchangeCopilotSessionToken(data.access_token)

        await env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS user_ai_configs (
             user_id TEXT PRIMARY KEY,
             encrypted_config TEXT NOT NULL,
             updated_at TEXT NOT NULL
           )`,
        ).run()
        const nextCfg = {
          provider: 'github-copilot',
          npm: '@ai-sdk/openai-compatible',
          authType: 'copilot_device',
          baseUrl: session.apiBase,
          model: selectedModel,
          apiKey: data.access_token,
        }
        const encrypted = await encryptText(JSON.stringify(nextCfg), encKey)
        const now = new Date().toISOString()
        await env.DB
          .prepare(
            `INSERT INTO user_ai_configs (user_id, encrypted_config, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET
               encrypted_config = excluded.encrypted_config,
               updated_at = excluded.updated_at`,
          )
          .bind(currentUser.id, encrypted, now)
          .run()

        return jsonResponse(
          {
            status: 'approved',
            configured: true,
            provider: 'github-copilot',
            authType: 'copilot_device',
            baseUrl: session.apiBase,
            model: selectedModel,
            hasApiKey: true,
            apiKeyMasked: 'ghu_••••(Copilot OAuth)',
            updatedAt: now,
          },
          allowedOrigin,
        )
      } catch (err) {
        return jsonResponse({ status: 'error', error: err?.message || 'Copilot 授权校验失败' }, allowedOrigin, 502)
      }
    }

    // ─── AI LLM Proxy (POST /api/ai/chat) ───────────────────────────
    // Requires an authenticated session. Supports GitHub Copilot (OAuth session token exchange),
    // Anthropic (/v1/messages), and all OpenAI-compatible providers from models.dev.
    if (url.pathname === '/api/ai/chat' && request.method === 'POST') {
      if (!currentUser) {
        return jsonResponse({ error: '请先登录后再使用 AI 规划功能' }, allowedOrigin, 401)
      }
      let body
      try {
        body = await request.json()
      } catch {
        return jsonResponse({ error: '请求体不是有效的 JSON' }, allowedOrigin, 400)
      }

      let cfg = null
      if (env.DB) {
        await env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS user_ai_configs (
             user_id TEXT PRIMARY KEY,
             encrypted_config TEXT NOT NULL,
             updated_at TEXT NOT NULL
           )`,
        ).run()
        const row = await env.DB
          .prepare('SELECT encrypted_config FROM user_ai_configs WHERE user_id = ?')
          .bind(currentUser.id)
          .first()
        if (row?.encrypted_config) {
          const decrypted = await decryptText(row.encrypted_config, encKey)
          cfg = JSON.parse(decrypted)
        }
      }

      if (!cfg?.apiKey || !cfg?.baseUrl || !cfg?.model) {
        return jsonResponse(
          { error: '尚未配置大模型，请先在「设置 → AI 模型配置」中选择服务商并完成连接。' },
          allowedOrigin,
          400,
        )
      }

      const messages = Array.isArray(body?.messages) ? body.messages : []
      if (!messages.length) {
        return jsonResponse({ error: 'messages 不能为空' }, allowedOrigin, 400)
      }

      const safeMaxTokens = Math.max(
        256,
        Math.min(4096, typeof body?.maxTokens === 'number' ? Math.round(body.maxTokens) : 3000),
      )

      const fetchWithTimeout = async (target, init, timeoutMs = 75000) => {
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), timeoutMs)
        try {
          return await fetch(target, { ...init, signal: ctrl.signal })
        } finally {
          clearTimeout(timer)
        }
      }

      try {
        // Protocol A: Anthropic native /v1/messages
        if (cfg.provider === 'anthropic' || cfg.npm === '@ai-sdk/anthropic') {
          const systemText = messages
            .filter((m) => m.role === 'system')
            .map((m) => m.content)
            .join('\n\n')
          const nonSystem = messages.filter((m) => m.role !== 'system')
          const upstream = await fetchWithTimeout(`${cfg.baseUrl.replace(/\/+$/, '')}/messages`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': cfg.apiKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
              model: cfg.model,
              max_tokens: safeMaxTokens,
              system: systemText || undefined,
              messages: nonSystem,
            }),
          })
          const rawText = await upstream.text()
          if (!upstream.ok) {
            let errMsg = `Anthropic 返回 ${upstream.status}`
            try {
              const p = JSON.parse(rawText)
              errMsg = p?.error?.message || errMsg
            } catch {
              // ignore
            }
            return jsonResponse({ error: errMsg, status: upstream.status }, allowedOrigin, 502)
          }
          const data = JSON.parse(rawText)
          const content = Array.isArray(data?.content)
            ? data.content.map((c) => c?.text || '').join('')
            : ''
          return jsonResponse({ content, model: data?.model || cfg.model }, allowedOrigin)
        }

        // Protocol B: GitHub Copilot (exchange GitHub OAuth token for Copilot session JWT + OpenCode headers)
        let targetBase = cfg.baseUrl.replace(/\/+$/, '')
        let authBearer = cfg.apiKey
        const reqHeaders = {
          'Content-Type': 'application/json',
        }
        if (cfg.provider === 'github-copilot') {
          const session = await exchangeCopilotSessionToken(cfg.apiKey)
          targetBase = session.apiBase
          authBearer = session.token
          Object.assign(reqHeaders, COPILOT_HEADERS)
        }
        reqHeaders.Authorization = `Bearer ${authBearer}`

        const endpoint = targetBase.endsWith('/chat/completions')
          ? targetBase
          : `${targetBase}/chat/completions`

        if (!/^https:\/\/[a-zA-Z0-9.-]+/.test(endpoint)) {
          return jsonResponse({ error: 'Base URL 必须以 https:// 开头' }, allowedOrigin, 400)
        }

        const payload = {
          model: cfg.model,
          messages,
          temperature: typeof body?.temperature === 'number' ? body.temperature : 0.4,
          max_tokens: safeMaxTokens,
        }
        if (body?.responseFormat === 'json_object') {
          payload.response_format = { type: 'json_object' }
        }

        const sendUpstream = async () => {
          const r = await fetchWithTimeout(endpoint, {
            method: 'POST',
            headers: reqHeaders,
            body: JSON.stringify(payload),
          })
          const t = await r.text()
          return { r, t }
        }

        let { r: upstream, t: rawText } = await sendUpstream()

        // Gracefully retry when models reject response_format, temperature, or max_tokens
        if (!upstream.ok && (upstream.status === 400 || upstream.status === 422)) {
          let retried = false
          if (payload.response_format) {
            delete payload.response_format
            retried = true
          }
          if (/temperature/i.test(rawText) && payload.temperature !== undefined) {
            delete payload.temperature
            retried = true
          }
          if (/max_completion_tokens/i.test(rawText) && payload.max_tokens !== undefined) {
            payload.max_completion_tokens = payload.max_tokens
            delete payload.max_tokens
            retried = true
          }
          if (retried) {
            ;({ r: upstream, t: rawText } = await sendUpstream())
          }
        }

        if (!upstream.ok) {
          let errMsg = `模型接口返回 ${upstream.status}`
          try {
            const parsedErr = JSON.parse(rawText)
            errMsg = parsedErr?.error?.message || parsedErr?.message || errMsg
          } catch {
            // keep default errMsg
          }
          return jsonResponse({ error: errMsg, status: upstream.status }, allowedOrigin, 502)
        }
        const data = JSON.parse(rawText)
        const msg = data?.choices?.[0]?.message || {}
        let content = ''
        if (typeof msg.content === 'string') {
          content = msg.content
        } else if (Array.isArray(msg.content)) {
          content = msg.content
            .map((part) => (typeof part === 'string' ? part : part?.text || ''))
            .join('')
        } else if (typeof data?.choices?.[0]?.text === 'string') {
          content = data.choices[0].text
        }
        if (!content.trim() && typeof msg.reasoning_content === 'string') {
          content = msg.reasoning_content
        }
        return jsonResponse(
          {
            content,
            model: data?.model || cfg.model,
            finishReason: data?.choices?.[0]?.finish_reason || null,
            usage: data?.usage || null,
          },
          allowedOrigin,
        )
      } catch (err) {
        const isAbort = err?.name === 'AbortError'
        return jsonResponse(
          {
            error: isAbort
              ? '模型响应超时（>75秒）。长提示词建议精简或拆分为多轮发送，或在设置中换更快的模型。'
              : `请求模型服务失败：${err?.message || '网络异常'}`,
          },
          allowedOrigin,
          isAbort ? 504 : 502,
        )
      }
    }

    if (!currentUser) {
      return jsonResponse({ error: 'Unauthorized' }, allowedOrigin, 401)
    }

    if (!env.DB) {
      return jsonResponse({ error: 'D1 database binding DB not configured' }, allowedOrigin, 501)
    }

    // ─── Join Shared Trip (POST /api/shared/:token/join) ─────────────
    const joinMatch = url.pathname.match(/^\/api\/shared\/([^/]+)\/join$/)
    if (joinMatch && request.method === 'POST') {
      const token = joinMatch[1]
      const link = await env.DB
        .prepare('SELECT trip_id, role FROM share_links WHERE token = ?')
        .bind(token)
        .first()
      if (!link) return jsonResponse({ error: '分享链接无效' }, allowedOrigin, 404)

      const existingRole = await getMemberRole(env.DB, link.trip_id, currentUser.id)
      const roleToSet =
        existingRole === 'owner'
          ? 'owner'
          : existingRole === 'editor' || link.role === 'editor'
            ? 'editor'
            : 'viewer'

      await env.DB
        .prepare(
          `INSERT INTO trip_members (trip_id, user_id, user_name, user_email, user_avatar, role, joined_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(trip_id, user_id) DO UPDATE SET role = excluded.role, user_name = excluded.user_name, user_avatar = excluded.user_avatar`,
        )
        .bind(
          link.trip_id,
          currentUser.id,
          currentUser.name,
          currentUser.email,
          currentUser.avatarUrl || '',
          roleToSet,
          new Date().toISOString(),
        )
        .run()

      return jsonResponse({ ok: true, tripId: link.trip_id, role: roleToSet }, allowedOrigin)
    }

    // ─── List All Trips & Cloud Photos (GET /api/trips) ────────────
    if (url.pathname === '/api/trips' && request.method === 'GET') {
      const rows = await env.DB
        .prepare(
          `SELECT t.id, t.owner_id, t.owner_name, t.data_json, t.updated_at, m.role
           FROM trip_members m
           JOIN trips t ON t.id = m.trip_id
           WHERE m.user_id = ?
           ORDER BY t.updated_at DESC`,
        )
        .bind(currentUser.id)
        .all()

      const trips = await Promise.all(
        (rows.results || []).map(async (r) => ({
          ...JSON.parse(await decryptText(r.data_json, encKey)),
          updatedAt: r.updated_at,
          role: r.role,
          ownerId: r.owner_id,
          ownerName: r.owner_name || undefined,
        })),
      )

      let photos = []
      if (trips.length > 0) {
        const placeholders = trips.map(() => '?').join(',')
        const pRows = await env.DB
          .prepare(`SELECT * FROM photos WHERE trip_id IN (${placeholders}) ORDER BY created_at DESC`)
          .bind(...trips.map((t) => t.id))
          .all()
        photos = (pRows.results || []).map((r) => formatPhotoRow(r, url.origin))
      }

      return jsonResponse({ trips, photos }, allowedOrigin)
    }

    // ─── Upsert Single Trip (PUT /api/trips/:id) ───────────────────
    const tripMatch = url.pathname.match(/^\/api\/trips\/([^/]+)$/)
    if (tripMatch && request.method === 'PUT') {
      const tripId = decodeURIComponent(tripMatch[1])
      const trip = await request.json()
      const existing = await env.DB
        .prepare('SELECT id, owner_id FROM trips WHERE id = ?')
        .bind(tripId)
        .first()

      const now = new Date().toISOString()
      const cleanTrip = { ...trip, id: tripId, updatedAt: now }
      delete cleanTrip.role
      delete cleanTrip.ownerId
      delete cleanTrip.ownerName
      const encryptedPayload = await encryptText(JSON.stringify(cleanTrip), encKey)

      if (!existing) {
        await env.DB
          .prepare(
            'INSERT INTO trips (id, owner_id, owner_name, owner_avatar, data_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .bind(
            tripId,
            currentUser.id,
            currentUser.name,
            currentUser.avatarUrl || '',
            encryptedPayload,
            now,
          )
          .run()

        await env.DB
          .prepare(
            'INSERT OR REPLACE INTO trip_members (trip_id, user_id, user_name, user_email, user_avatar, role, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          )
          .bind(
            tripId,
            currentUser.id,
            currentUser.name,
            currentUser.email,
            currentUser.avatarUrl || '',
            'owner',
            now,
          )
          .run()

        return jsonResponse({ ok: true, role: 'owner', updatedAt: now }, allowedOrigin)
      }

      const role = await getMemberRole(env.DB, tripId, currentUser.id)
      if (role !== 'owner' && role !== 'editor') {
        return jsonResponse({ error: '仅查看权限，无法保存修改' }, allowedOrigin, 403)
      }

      await env.DB
        .prepare('UPDATE trips SET data_json = ?, updated_at = ? WHERE id = ?')
        .bind(encryptedPayload, now, tripId)
        .run()

      return jsonResponse({ ok: true, role, updatedAt: now }, allowedOrigin)
    }

    if (tripMatch && request.method === 'DELETE') {
      const tripId = decodeURIComponent(tripMatch[1])
      const role = await getMemberRole(env.DB, tripId, currentUser.id)
      if (role !== 'owner') {
        return jsonResponse({ error: '只有行程创建者可以删除' }, allowedOrigin, 403)
      }
      if (env.PHOTOS) {
        const pRows = await env.DB
          .prepare('SELECT r2_key FROM photos WHERE trip_id = ?')
          .bind(tripId)
          .all()
        for (const p of pRows.results || []) {
          await env.PHOTOS.delete(p.r2_key).catch(() => {})
        }
      }
      await env.DB.prepare('DELETE FROM trips WHERE id = ?').bind(tripId).run()
      return jsonResponse({ ok: true }, allowedOrigin)
    }

    // ─── Share Link Management (POST /api/trips/:id/share) ──────────
    const shareMatch = url.pathname.match(/^\/api\/trips\/([^/]+)\/share$/)
    if (shareMatch && request.method === 'POST') {
      const tripId = decodeURIComponent(shareMatch[1])
      const role = await getMemberRole(env.DB, tripId, currentUser.id)
      if (role !== 'owner' && role !== 'editor') {
        return jsonResponse({ error: '无权生成分享链接' }, allowedOrigin, 403)
      }
      const body = await request.json().catch(() => ({}))
      const linkRole = body.role === 'editor' ? 'editor' : 'viewer'

      const existing = await env.DB
        .prepare('SELECT token FROM share_links WHERE trip_id = ? AND role = ?')
        .bind(tripId, linkRole)
        .first()

      const token = existing?.token || randomToken(16)
      if (!existing) {
        await env.DB
          .prepare('INSERT INTO share_links (token, trip_id, role, created_by, created_at) VALUES (?, ?, ?, ?, ?)')
          .bind(token, tripId, linkRole, currentUser.id, new Date().toISOString())
          .run()
      }

      return jsonResponse(
        {
          token,
          role: linkRole,
          shareUrl: `${frontendUrl}#share=${token}`,
        },
        allowedOrigin,
      )
    }

    // ─── Collaborators List (GET /api/trips/:id/members) ────────────
    const membersMatch = url.pathname.match(/^\/api\/trips\/([^/]+)\/members$/)
    if (membersMatch && request.method === 'GET') {
      const tripId = decodeURIComponent(membersMatch[1])
      const role = await getMemberRole(env.DB, tripId, currentUser.id)
      if (!role) return jsonResponse({ error: '无权查看' }, allowedOrigin, 403)
      const rows = await env.DB
        .prepare('SELECT user_id, user_name, user_email, user_avatar, role, joined_at FROM trip_members WHERE trip_id = ? ORDER BY joined_at ASC')
        .bind(tripId)
        .all()
      return jsonResponse({ members: rows.results || [] }, allowedOrigin)
    }

    // ─── Upload Photo to R2 + Metadata in D1 (POST /api/trips/:id/photos)
    const uploadPhotoMatch = url.pathname.match(/^\/api\/trips\/([^/]+)\/photos$/)
    if (uploadPhotoMatch && request.method === 'POST') {
      const tripId = decodeURIComponent(uploadPhotoMatch[1])
      const role = await getMemberRole(env.DB, tripId, currentUser.id)
      if (role !== 'owner' && role !== 'editor') {
        return jsonResponse({ error: '仅查看权限，无法上传照片' }, allowedOrigin, 403)
      }
      if (!env.PHOTOS) {
        return jsonResponse({ error: 'R2 存储桶未配置' }, allowedOrigin, 501)
      }
      const body = await request.json()
      const decoded = dataUrlToUint8Array(body.dataUrl || '')
      if (!decoded) return jsonResponse({ error: '无效的图片数据' }, allowedOrigin, 400)

      const photoId = body.id || `ph-${randomToken(8)}`
      const ext = decoded.mimeType.includes('png') ? 'png' : decoded.mimeType.includes('webp') ? 'webp' : 'jpg'
      const r2Key = `${tripId}/${photoId}.${ext}`

      const { cipher, ivB64 } = await encryptBytes(decoded.bytes, encKey)
      await env.PHOTOS.put(r2Key, cipher, {
        httpMetadata: { contentType: decoded.mimeType },
        customMetadata: { encrypted: 'aes-gcm-v1', iv: ivB64 },
      })

      const now = new Date().toISOString()
      await env.DB
        .prepare(
          `INSERT INTO photos (id, trip_id, day_index, stop_id, caption, mood, taken_at, r2_key, mime_type, width, height, uploaded_by, uploader_name, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          photoId,
          tripId,
          Number(body.dayIndex) || 0,
          body.stopId || null,
          String(body.caption || ''),
          body.mood || null,
          String(body.takenAt || now.slice(0, 10)),
          r2Key,
          decoded.mimeType,
          body.width || null,
          body.height || null,
          currentUser.id,
          currentUser.name,
          now,
        )
        .run()

      return jsonResponse(
        {
          photo: formatPhotoRow(
            {
              id: photoId,
              trip_id: tripId,
              day_index: Number(body.dayIndex) || 0,
              stop_id: body.stopId || null,
              caption: String(body.caption || ''),
              mood: body.mood || null,
              taken_at: String(body.takenAt || now.slice(0, 10)),
              r2_key: r2Key,
              width: body.width || null,
              height: body.height || null,
              uploaded_by: currentUser.id,
              uploader_name: currentUser.name,
            },
            url.origin,
          ),
        },
        allowedOrigin,
      )
    }

    // ─── Delete Cloud Photo (DELETE /api/photos/:id) ────────────────
    const photoDelMatch = url.pathname.match(/^\/api\/photos\/([^/]+)$/)
    if (photoDelMatch && request.method === 'DELETE') {
      const photoId = decodeURIComponent(photoDelMatch[1])
      const row = await env.DB
        .prepare('SELECT id, trip_id, r2_key, uploaded_by FROM photos WHERE id = ?')
        .bind(photoId)
        .first()
      if (!row) return jsonResponse({ error: '照片不存在' }, allowedOrigin, 404)

      const role = await getMemberRole(env.DB, row.trip_id, currentUser.id)
      if (role !== 'owner' && role !== 'editor' && row.uploaded_by !== currentUser.id) {
        return jsonResponse({ error: '无权删除此照片' }, allowedOrigin, 403)
      }
      if (env.PHOTOS) await env.PHOTOS.delete(row.r2_key).catch(() => {})
      await env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(photoId).run()
      return jsonResponse({ ok: true }, allowedOrigin)
    }

    // ─── Encrypted User AI Model Config (GET/PUT/DELETE /api/ai/config) ───
    if (url.pathname === '/api/ai/config') {
      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS user_ai_configs (
           user_id TEXT PRIMARY KEY,
           encrypted_config TEXT NOT NULL,
           updated_at TEXT NOT NULL
         )`,
      ).run()

      if (request.method === 'GET') {
        const row = await env.DB
          .prepare('SELECT encrypted_config, updated_at FROM user_ai_configs WHERE user_id = ?')
          .bind(currentUser.id)
          .first()
        if (!row?.encrypted_config) {
          return jsonResponse({ configured: false }, allowedOrigin)
        }
        try {
          const parsed = JSON.parse(await decryptText(row.encrypted_config, encKey))
          const rawKey = String(parsed.apiKey || '')
          const masked =
            rawKey.length > 8
              ? `${rawKey.slice(0, 4)}••••${rawKey.slice(-4)}`
              : rawKey
                ? '••••••••'
                : ''
          return jsonResponse(
            {
              configured: Boolean(parsed.apiKey && parsed.baseUrl && parsed.model),
              provider: parsed.provider || 'custom',
              npm: parsed.npm || '@ai-sdk/openai-compatible',
              authType: parsed.authType || 'api_key',
              baseUrl: parsed.baseUrl || '',
              model: parsed.model || '',
              hasApiKey: Boolean(rawKey),
              apiKeyMasked: parsed.authType === 'copilot_device' ? 'ghu_••••(Copilot OAuth)' : masked,
              updatedAt: row.updated_at,
            },
            allowedOrigin,
          )
        } catch {
          return jsonResponse({ configured: false }, allowedOrigin)
        }
      }

      if (request.method === 'PUT') {
        const body = await request.json()
        let existing = null
        const existingRow = await env.DB
          .prepare('SELECT encrypted_config FROM user_ai_configs WHERE user_id = ?')
          .bind(currentUser.id)
          .first()
        if (existingRow?.encrypted_config) {
          try {
            existing = JSON.parse(await decryptText(existingRow.encrypted_config, encKey))
          } catch {
            // ignore corrupted previous config
          }
        }
        const nextProvider = String(body?.provider || 'custom')
        const nextAuthType =
          body?.authType ||
          (existing?.provider === nextProvider ? existing?.authType : undefined) ||
          'api_key'
        const nextCfg = {
          provider: nextProvider,
          npm: String(body?.npm || existing?.npm || '@ai-sdk/openai-compatible'),
          authType: nextAuthType,
          baseUrl: String(body?.baseUrl || '').trim(),
          model: String(body?.model || '').trim(),
          apiKey: body?.apiKey ? String(body.apiKey).trim() : String(existing?.apiKey || ''),
        }
        if (!nextCfg.baseUrl || !nextCfg.model || !nextCfg.apiKey) {
          return jsonResponse({ error: '请完整填写 Base URL、模型名称与 API Key' }, allowedOrigin, 400)
        }
        const encrypted = await encryptText(JSON.stringify(nextCfg), encKey)
        const now = new Date().toISOString()
        await env.DB
          .prepare(
            `INSERT INTO user_ai_configs (user_id, encrypted_config, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET
               encrypted_config = excluded.encrypted_config,
               updated_at = excluded.updated_at`,
          )
          .bind(currentUser.id, encrypted, now)
          .run()
        const rawKey = nextCfg.apiKey
        return jsonResponse(
          {
            ok: true,
            configured: true,
            provider: nextCfg.provider,
            npm: nextCfg.npm,
            authType: nextCfg.authType,
            baseUrl: nextCfg.baseUrl,
            model: nextCfg.model,
            hasApiKey: true,
            apiKeyMasked:
              nextCfg.authType === 'copilot_device'
                ? 'ghu_••••(Copilot OAuth)'
                : rawKey.length > 8
                  ? `${rawKey.slice(0, 4)}••••${rawKey.slice(-4)}`
                  : '••••••••',
            updatedAt: now,
          },
          allowedOrigin,
        )
      }

      if (request.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM user_ai_configs WHERE user_id = ?').bind(currentUser.id).run()
        return jsonResponse({ ok: true, configured: false }, allowedOrigin)
      }
    }

    return new Response('Not Found', { status: 404, headers: corsHeaders(allowedOrigin) })
  },
}
