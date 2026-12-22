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
    const allowedOrigin = env.ALLOWED_ORIGIN || 'https://joei4cm.github.io'
    const frontendUrl = env.FRONTEND_URL || 'https://joei4cm.github.io/TravelBeaver/'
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
            wechat: Boolean(env.WECHAT_APP_ID),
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

    // ─── WeChat OAuth 2.0 (PC QRConnect & Mobile OAuth) ────────────
    if (url.pathname === '/auth/wechat/login') {
      if (!env.WECHAT_APP_ID) {
        return new Response(
          `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>微信登录待配置</title><body style="font-family:system-ui,sans-serif;background:#F6F2EA;color:#1F2421;padding:32px;max-width:520px;margin:0 auto;line-height:1.6"><h2>微信登录尚未配置密钥</h2><p>请在 GitHub Repo Secrets 中添加以下密钥并重新运行 <strong>Deploy Cloudflare Worker API</strong>：</p><ul><li><code>WECHAT_APP_ID</code>（微信开放平台网站应用 AppID）</li><li><code>WECHAT_APP_SECRET</code>（微信开放平台网站应用 AppSecret）</li></ul><p>并在微信开放平台将授权回调域设置为自定义域名（或你的 Worker 域名）。</p><p><a href="${frontendUrl}" style="color:#C2593F;font-weight:600">← 返回海狸旅行</a></p></body></html>`,
          { status: 501, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
        )
      }
      const redirectUri = `${url.origin}/auth/wechat/callback`
      const ua = request.headers.get('User-Agent') || ''
      const isWeChatInApp = /MicroMessenger/i.test(ua)
      const state = url.searchParams.get('redirect') === 'app' ? 'app' : 'web'

      if (isWeChatInApp) {
        const target = new URL('https://open.weixin.qq.com/connect/oauth2/authorize')
        target.searchParams.set('appid', env.WECHAT_APP_ID)
        target.searchParams.set('redirect_uri', redirectUri)
        target.searchParams.set('response_type', 'code')
        target.searchParams.set('scope', 'snsapi_userinfo')
        target.searchParams.set('state', state)
        return Response.redirect(`${target.toString()}#wechat_redirect`, 302)
      }

      const target = new URL('https://open.weixin.qq.com/connect/qrconnect')
      target.searchParams.set('appid', env.WECHAT_APP_ID)
      target.searchParams.set('redirect_uri', redirectUri)
      target.searchParams.set('response_type', 'code')
      target.searchParams.set('scope', 'snsapi_login')
      target.searchParams.set('state', state)
      return Response.redirect(`${target.toString()}#wechat_redirect`, 302)
    }

    if (url.pathname === '/auth/wechat/callback') {
      const code = url.searchParams.get('code')
      const state = url.searchParams.get('state') || 'web'
      if (!code) return new Response('Missing code', { status: 400 })
      if (!env.WECHAT_APP_ID || !env.WECHAT_APP_SECRET) {
        return new Response('Missing WECHAT_APP_ID or WECHAT_APP_SECRET', { status: 500 })
      }

      const tokenUrl = new URL('https://api.weixin.qq.com/sns/oauth2/access_token')
      tokenUrl.searchParams.set('appid', env.WECHAT_APP_ID)
      tokenUrl.searchParams.set('secret', env.WECHAT_APP_SECRET)
      tokenUrl.searchParams.set('code', code)
      tokenUrl.searchParams.set('grant_type', 'authorization_code')
      const tokenRes = await fetch(tokenUrl.toString())
      const tokenData = await tokenRes.json()
      if (!tokenData.access_token || !tokenData.openid) {
        return new Response(`WeChat token exchange failed: ${JSON.stringify(tokenData)}`, { status: 400 })
      }

      const profileUrl = new URL('https://api.weixin.qq.com/sns/userinfo')
      profileUrl.searchParams.set('access_token', tokenData.access_token)
      profileUrl.searchParams.set('openid', tokenData.openid)
      profileUrl.searchParams.set('lang', 'zh_CN')
      const profileRes = await fetch(profileUrl.toString())
      const profile = await profileRes.json()

      const uid = profile.unionid || tokenData.openid
      const user = {
        id: `wechat:${uid}`,
        provider: 'wechat',
        name: profile.nickname || '微信旅人',
        handle: `wx_${String(uid).slice(-6)}`,
        email: `${String(uid).slice(-8)}@wechat.local`,
        avatarUrl: profile.headimgurl || '',
        mode: 'oauth',
        exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      }
      const session = await signToken(user, sessionSecret)
      return Response.redirect(
        state === 'app'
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

    return new Response('Not Found', { status: 404, headers: corsHeaders(allowedOrigin) })
  },
}
