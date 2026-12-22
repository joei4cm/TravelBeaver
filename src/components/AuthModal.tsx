import { useState } from 'react'
import { CheckCircle2, Mail, ShieldCheck, X } from 'lucide-react'
import type { AuthConfig, UserProfile } from '../types/travel'
import { BrandMark } from './BrandMark'

interface AuthModalProps {
  open: boolean
  authConfig: AuthConfig
  currentUser: UserProfile | null
  onClose: () => void
  onAuthenticated: (user: UserProfile) => void
  onOpenSettings: () => void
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

export function AuthModal({
  open,
  authConfig,
  currentUser,
  onClose,
  onAuthenticated,
  onOpenSettings,
}: AuthModalProps) {
  const [step, setStep] = useState<'choose' | 'google' | 'github'>('choose')
  const [gmailInput, setGmailInput] = useState('traveler@gmail.com')
  const [displayName, setDisplayName] = useState('')
  const [ghUsername, setGhUsername] = useState('joei4cm')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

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
        const user: UserProfile = {
          id: `github:${data.login}`,
          provider: 'github',
          name: data.name || data.login,
          handle: `@${data.login}`,
          email: data.email || `${data.login}@users.noreply.github.com`,
          avatarUrl: data.avatar_url || '',
          mode: 'api',
          signedInAt: new Date().toISOString(),
        }
        onAuthenticated(user)
        setStep('choose')
        onClose()
      } else {
        // Fallback cleanly to local GitHub profile if rate-limited or offline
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
      }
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

  function handleGmailLogin() {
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
      mode: authConfig.googleClientId ? 'oauth' : 'local',
      signedInAt: new Date().toISOString(),
    })
    setStep('choose')
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <BrandMark size={38} />
            <div>
              <h2 className="modal-title">登录 TravelBeaver 河狸漫旅</h2>
              <p className="modal-sub">通过 Gmail 或 GitHub 开启你的专属旅行空间</p>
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
                    {authConfig.googleClientId
                      ? '已配置 Google OAuth Client ID'
                      : '本地独立账号空间 · 可在设置中绑定真实 OAuth'}
                  </div>
                </div>
                <Mail size={16} style={{ opacity: 0.45 }} />
              </button>

              <button
                id="auth-choose-github"
                className="auth-provider-btn"
                onClick={() => {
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
                    自动同步你的 GitHub 公开头像与昵称
                  </div>
                </div>
                <CheckCircle2 size={16} style={{ opacity: 0.45 }} />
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
                  当前运行于 <strong>GitHub Pages 静态托管环境</strong>，每个 Gmail / GitHub 账号拥有彼此隔离的本地存储与 IndexedDB 相册空间。如需启用企业级 OAuth 回调，可随时前往{' '}
                  <button
                    style={{ color: 'var(--accent-terracotta)', fontWeight: 600, textDecoration: 'underline' }}
                    onClick={() => {
                      onClose()
                      onOpenSettings()
                    }}
                  >
                    设置
                  </button>{' '}
                  配置 Client ID。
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
              <div className="field">
                <label className="field-label" htmlFor="gmail-input">
                  Gmail 邮箱地址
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
                  旅人昵称（可选）
                </label>
                <input
                  id="gmail-name"
                  className="input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="例如：林屿 / Alex"
                />
              </div>
              {error && <div style={{ color: '#a32e22', fontSize: 12.5 }}>{error}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
                <button className="btn btn-ghost" onClick={() => setStep('choose')}>
                  返回
                </button>
                <button className="btn btn-primary" onClick={handleGmailLogin} id="btn-confirm-gmail">
                  进入我的旅行手帐
                </button>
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
