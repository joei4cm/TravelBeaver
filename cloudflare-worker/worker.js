/**
 * 海狸旅行 TravelBeaver — Cloudflare Worker Auth & Sync Backend
 * Supports:
 *   - Real GitHub OAuth 2.0 (/auth/github/login & /auth/github/callback)
 *   - Real Google OAuth 2.0 (/auth/google/login & /auth/google/callback)
 *   - HMAC-SHA256 signed session tokens (/api/me)
 *   - Optional Cloudflare KV trip sync (GET/PUT /api/trips)
 */

const JSON_HEADERS = (origin) => ({
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': origin || '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const allowedOrigin = env.ALLOWED_ORIGIN || 'https://joei4cm.github.io'
    const frontendUrl = env.FRONTEND_URL || 'https://joei4cm.github.io/TravelBeaver/'
    const sessionSecret = env.SESSION_SECRET || 'please-set-SESSION_SECRET-in-cloudflare'

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: JSON_HEADERS(allowedOrigin) })
    }

    // Health check
    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response(
        JSON.stringify({ ok: true, service: 'TravelBeaver Cloudflare Worker' }),
        { headers: JSON_HEADERS(allowedOrigin) },
      )
    }

    // ─── GitHub OAuth ───────────────────────────────────────────────
    if (url.pathname === '/auth/github/login') {
      const ghClientId = env.GH_CLIENT_ID || env.GITHUB_CLIENT_ID
      if (!ghClientId) {
        return new Response('Missing GH_CLIENT_ID', { status: 500 })
      }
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
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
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
      if (!env.GOOGLE_CLIENT_ID) {
        return new Response('Missing GOOGLE_CLIENT_ID', { status: 500 })
      }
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
      return Response.redirect(`${frontendUrl}#auth_token=${encodeURIComponent(session)}`, 302)
    }

    // ─── Authenticated API ──────────────────────────────────────────
    const authHeader = request.headers.get('Authorization') || ''
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    const currentUser = await verifyToken(bearer, sessionSecret)

    if (url.pathname === '/api/me') {
      if (!currentUser) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: JSON_HEADERS(allowedOrigin),
        })
      }
      return new Response(JSON.stringify({ user: currentUser }), {
        headers: JSON_HEADERS(allowedOrigin),
      })
    }

    if (url.pathname === '/api/trips') {
      if (!currentUser) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: JSON_HEADERS(allowedOrigin),
        })
      }
      if (!env.TRIPS_KV) {
        return new Response(JSON.stringify({ error: 'KV binding TRIPS_KV not configured' }), {
          status: 501,
          headers: JSON_HEADERS(allowedOrigin),
        })
      }
      const key = `trips:${currentUser.id}`
      if (request.method === 'GET') {
        const raw = await env.TRIPS_KV.get(key)
        return new Response(JSON.stringify({ trips: raw ? JSON.parse(raw) : null }), {
          headers: JSON_HEADERS(allowedOrigin),
        })
      }
      if (request.method === 'PUT') {
        const body = await request.json()
        await env.TRIPS_KV.put(key, JSON.stringify(body.trips || []))
        return new Response(JSON.stringify({ ok: true }), {
          headers: JSON_HEADERS(allowedOrigin),
        })
      }
    }

    return new Response('Not Found', { status: 404, headers: JSON_HEADERS(allowedOrigin) })
  },
}
