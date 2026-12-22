import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Mail, ShieldCheck, X } from 'lucide-react'
import type { AuthConfig, UserProfile } from '../types/travel'
import { BrandMark } from './BrandMark'

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string
            callback: (res: { credential?: string }) => void
            auto_select?: boolean
          }) => void
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black'
              size?: 'large' | 'medium' | 'small'
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin'
              shape?: 'rectangular' | 'pill' | 'circle' | 'square'
              width?: number
              locale?: string
            },
          ) => void
        }
      }
    }
  }
}

interface AuthModalProps {
  open: boolean
  authConfig: AuthConfig
  currentUser: UserProfile | null
  onClose: () => void
  onAuthenticated: (user: UserProfile) => void
  onSaveAuthConfig: (cfg: AuthConfig) => void
  onOpenSettings: () => void
}

function decodeJwtPayload(token: string): Record<string, string> | null {
  try {
    const part = token.split('.')[1]
    if (!part) return null
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join(''),
    )
    return JSON.parse(json)
  } catch {
    return null
  }
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

function GitHubIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="#1F2421" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.97 10.97 0 0 1 5.77 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.58.23 2.75.12 3.04.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.35.78 1.05.78 2.12 0 1.53-.01 2.76-.01 3.14 0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
    </svg>
  )
}

function WeChatIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="#07C160" aria-hidden="true">
      <path d="M9.5 4C5.36 4 2 6.82 2 10.3c0 2.02 1.12 3.81 2.86 4.97l-.72 2.15 2.52-1.27c.88.28 1.84.45 2.84.45.32 0 .64-.02.95-.05-.21-.59-.33-1.22-.33-1.88 0-3.36 3.1-6.08 6.92-6.08.28 0 .56.02.83.05C16.97 5.95 13.56 4 9.5 4zm-2.4 4.2a1.05 1.05 0 1 1 0 2.1 1.05 1.05 0 0 1 0-2.1zm4.8 0a1.05 1.05 0 1 1 0 2.1 1.05 1.05 0 0 1 0-2.1zm5.14 1.68c-3.13 0-5.67 2.2-5.67 4.91 0 2.72 2.54 4.92 5.67 4.92.76 0 1.48-.13 2.14-.36l1.94.97-.55-1.66C21.84 17.77 22.7 16.36 22.7 14.8c0-2.72-2.54-4.92-5.66-4.92zm-1.88 3.22a.88.88 0 1 1 0 1.76.88.88 0 0 1 0-1.76zm3.76 0a.88.88 0 1 1 0 1.76.88.88 0 0 1 0-1.76z" />
    </svg>
  )
}

export function AuthModal({
  open,
  authConfig,
  currentUser,
  onClose,
  onAuthenticated,
  onSaveAuthConfig,
  onOpenSettings,
}: AuthModalProps) {
  const [step, setStep] = useState<'choose' | 'google' | 'github'>('choose')
  const [gmailInput, setGmailInput] = useState('traveler@gmail.com')
  const [displayName, setDisplayName] = useState('')
  const [clientIdDraft, setClientIdDraft] = useState(authConfig.googleClientId || '')
  const [ghUsername, setGhUsername] = useState('joei4cm')
  const [loading, setLoading] = useState(false)
  const [gisReady, setGisReady] = useState(false)
  const [error, setError] = useState('')
  const gsiBtnRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setClientIdDraft(authConfig.googleClientId || '')
  }, [authConfig.googleClientId])

  // Render real Google Identity Services button whenever client ID is present
  useEffect(() => {
    if (!open || step !== 'google' || !authConfig.googleClientId) {
      setGisReady(false)
      return
    }

    let attempts = 0
    const tryInit = () => {
      const idApi = window.google?.accounts?.id
      if (idApi && gsiBtnRef.current) {
        try {
          gsiBtnRef.current.innerHTML = ''
          idApi.initialize({
            client_id: authConfig.googleClientId!,
            callback: (res) => {
              if (!res.credential) {
                setError('Google 授权未返回凭证，请重试。')
                return
              }
              const payload = decodeJwtPayload(res.credential)
              if (!payload?.email) {
                setError('无法解析 Google 账号信息。')
                return
              }
              onAuthenticated({
                id: `google:${payload.sub || payload.email}`,
                provider: 'google',
                name: payload.name || payload.email.split('@')[0],
                handle: payload.email,
                email: payload.email,
                avatarUrl: payload.picture || '',
                mode: 'oauth',
                signedInAt: new Date().toISOString(),
              })
              setStep('choose')
              onClose()
            },
          })
          idApi.renderButton(gsiBtnRef.current, {
            theme: 'outline',
            size: 'large',
            text: 'continue_with',
            shape: 'pill',
            width: 320,
            locale: 'zh_CN',
          })
          setGisReady(true)
          setError('')
        } catch {
          setError('Google Client ID 初始化失败，请检查 Authorized JavaScript Origin 设置。')
        }
        return
      }
      if (attempts++ < 15) {
        setTimeout(tryInit, 250)
      }
    }
    tryInit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step, authConfig.googleClientId])

  if (!open) return null

  async function handleGitHubLogin() {
    const username = ghUsername.trim().replace(/^@/, '')
    if (!username) {
      setError('请输入你的 GitHub 用户名')
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`)
      if (res.ok) {
        const data = await res.json()
        onAuthenticated({
          id: `github:${data.login}`,
          provider: 'github',
          name: data.name || data.login,
          handle: `@${data.login}`,
          email: data.email || `${data.login}@users.noreply.github.com`,
          avatarUrl: data.avatar_url || '',
          mode: 'api',
          signedInAt: new Date().toISOString(),
        })
      } else {
        onAuthenticated({
          id: `github:${username}`,
          provider: 'github',
          name: username,
          handle: `@${username}`,
          email: `${username}@users.noreply.github.com`,
          avatarUrl: '',
          mode: 'local',
          signedInAt: new Date().toISOString(),
        })
      }
      setStep('choose')
      onClose()
    } catch {
      onAuthenticated({
        id: `github:${username}`,
        provider: 'github',
        name: username,
        handle: `@${username}`,
        email: `${username}@users.noreply.github.com`,
        avatarUrl: '',
        mode: 'local',
        signedInAt: new Date().toISOString(),
      })
      setStep('choose')
      onClose()
    } finally {
      setLoading(false)
    }
  }

  function handleBindClientId() {
    const id = clientIdDraft.trim()
    if (!id || !id.includes('.apps.googleusercontent.com')) {
      setError('请输入有效的 Google OAuth Web Client ID（格式：xxx.apps.googleusercontent.com）')
      return
    }
    setError('')
    onSaveAuthConfig({
      ...authConfig,
      googleClientId: id,
    })
  }

  function handleLocalGmailLogin() {
    const email = gmailInput.trim()
    if (!email || !email.includes('@')) {
      setError('请输入有效的 Gmail 邮箱地址')
      return
    }
    const baseName = displayName.trim() || email.split('@')[0]
    onAuthenticated({
      id: `google:${email.toLowerCase()}`,
      provider: 'google',
      name: baseName,
      handle: email,
      email,
      avatarUrl: '',
      mode: 'local',
      signedInAt: new Date().toISOString(),
    })
    setStep('choose')
    onClose()
  }

  const originStr = typeof window !== 'undefined' ? window.location.origin : 'https://joei4cm.github.io'
  const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <BrandMark size={38} />
            <div>
              <h2 className="modal-title">登录海狸旅行</h2>
              <p className="modal-sub">通过 Google、GitHub 或微信开启你的专属加密旅行空间</p>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭登录窗口">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {step === 'choose' && (
            <>
              <button
                id="auth-choose-google"
                className="auth-provider-btn"
                onClick={() => {
                  if (apiBase) {
                    window.location.href = `${apiBase}/auth/google/login`
                    return
                  }
                  setError('')
                  setStep('google')
                }}
              >
                <div className="auth-provider-icon">
                  <GoogleIcon />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>使用 Gmail / Google 账号登录</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {apiBase
                      ? '已连接 Cloudflare OAuth · 点击直接跳转 Google 官方授权'
                      : authConfig.googleClientId
                        ? '已绑定 Google OAuth Client ID · 支持官方一键授权登录'
                        : '支持绑定真实 Google OAuth Client ID，或使用本地邮箱空间'}
                  </div>
                </div>
                <Mail size={16} style={{ opacity: 0.45 }} />
              </button>

              <button
                id="auth-choose-github"
                className="auth-provider-btn"
                onClick={() => {
                  if (apiBase) {
                    window.location.href = `${apiBase}/auth/github/login`
                    return
                  }
                  setError('')
                  setStep('github')
                }}
              >
                <div className="auth-provider-icon">
                  <GitHubIcon />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>使用 GitHub 账号登录</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {apiBase
                      ? '已连接 Cloudflare OAuth · 点击直接跳转 GitHub 官方授权'
                      : '自动同步你的 GitHub 公开头像与昵称'}
                  </div>
                </div>
                <CheckCircle2 size={16} style={{ opacity: 0.45 }} />
              </button>

              <button
                id="auth-choose-wechat"
                className="auth-provider-btn"
                onClick={() => {
                  if (apiBase) {
                    window.location.href = `${apiBase}/auth/wechat/login`
                    return
                  }
                  onAuthenticated({
                    id: `wechat:local-${Date.now().toString(36)}`,
                    provider: 'wechat',
                    name: '微信旅人',
                    handle: 'wechat_local',
                    email: 'traveler@wechat.local',
                    avatarUrl: '',
                    mode: 'local',
                    signedInAt: new Date().toISOString(),
                  })
                  onClose()
                }}
              >
                <div className="auth-provider-icon" style={{ background: 'rgba(7, 193, 96, 0.1)' }}>
                  <WeChatIcon />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>使用微信登录</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {apiBase
                      ? '桌面端扫码 / 微信内一键授权（需配置 WECHAT_APP_ID）'
                      : '本地微信旅人模式'}
                  </div>
                </div>
                <CheckCircle2 size={16} style={{ opacity: 0.45, color: '#07C160' }} />
              </button>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-canvas)',
                  fontSize: 12,
                  color: 'var(--ink-secondary)',
                  lineHeight: 1.5,
                }}
              >
                <ShieldCheck size={16} style={{ color: 'var(--accent-pine)', flexShrink: 0, marginTop: 2 }} />
                <div>
                  登录后的行程与照片将自动通过 <strong>AES-256-GCM 加密</strong> 同步至你的 Cloudflare D1 / R2 私人空间，支持多端与好友协作。
                </div>
              </div>

              {currentUser && (
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center' }}>
                  当前已登录：{currentUser.name} ({currentUser.email})
                </div>
              )}
            </>
          )}

          {step === 'google' && (
            <>
              {/* Real Google OAuth section */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <GoogleIcon /> Google OAuth 真实授权绑定
                </div>

                {authConfig.googleClientId ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '6px 0' }}>
                    <div ref={gsiBtnRef} />
                    {!gisReady && (
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        正在加载 Google 授权按钮…
                      </div>
                    )}
                    <button
                      style={{ fontSize: 11.5, color: 'var(--ink-muted)', textDecoration: 'underline' }}
                      onClick={() => onSaveAuthConfig({ ...authConfig, googleClientId: undefined })}
                    >
                      更换或解除 Client ID 绑定
                    </button>
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 12, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                      前往 Google Cloud Console 创建免费的 <strong>OAuth 2.0 Web Client ID</strong>，并将已授权 JavaScript 来源设为：
                      <code style={{ display: 'inline-block', marginLeft: 4, padding: '1px 6px', borderRadius: 4, background: 'var(--bg-surface-elevated)' }}>
                        {originStr}
                      </code>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        className="input"
                        value={clientIdDraft}
                        onChange={(e) => setClientIdDraft(e.target.value)}
                        placeholder="xxxx.apps.googleusercontent.com"
                      />
                      <button
                        type="button"
                        className="btn btn-ink btn-sm"
                        style={{ height: 38 }}
                        onClick={handleBindClientId}
                      >
                        绑定
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Quick local Gmail fallback */}
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  或先以本地 Gmail 空间快速体验（无需配置 Client ID）：
                </div>
                <div className="form-grid-2">
                  <div className="field">
                    <label className="field-label" htmlFor="gmail-input">
                      Gmail 邮箱
                    </label>
                    <input
                      id="gmail-input"
                      className="input"
                      type="email"
                      value={gmailInput}
                      onChange={(e) => setGmailInput(e.target.value)}
                      placeholder="you@gmail.com"
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="gmail-name">
                      旅人昵称
                    </label>
                    <input
                      id="gmail-name"
                      className="input"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="例如：林屿"
                    />
                  </div>
                </div>
              </div>

              {error && <div style={{ color: '#a32e22', fontSize: 12.5 }}>{error}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <button
                  style={{ fontSize: 12, color: 'var(--ink-muted)', textDecoration: 'underline' }}
                  onClick={() => {
                    onClose()
                    onOpenSettings()
                  }}
                >
                  打开高级设置
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-ghost" onClick={() => setStep('choose')}>
                    返回
                  </button>
                  <button className="btn btn-primary" onClick={handleLocalGmailLogin} id="btn-confirm-gmail">
                    进入本地手帐
                  </button>
                </div>
              </div>
            </>
          )}

          {step === 'github' && (
            <>
              <div className="field">
                <label className="field-label" htmlFor="gh-username-input">
                  GitHub 用户名
                </label>
                <input
                  id="gh-username-input"
                  className="input"
                  value={ghUsername}
                  onChange={(e) => setGhUsername(e.target.value)}
                  placeholder="例如：joei4cm"
                />
                <span className="field-hint">
                  将通过 GitHub Public API 获取公开头像与显示名称，无需填写密码。
                </span>
              </div>
              {error && <div style={{ color: '#a32e22', fontSize: 12.5 }}>{error}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
                <button className="btn btn-ghost" onClick={() => setStep('choose')}>
                  返回
                </button>
                <button
                  className="btn btn-ink"
                  onClick={handleGitHubLogin}
                  disabled={loading}
                  id="btn-confirm-github"
                >
                  {loading ? '正在拉取 GitHub 档案…' : '使用 GitHub 登录'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
