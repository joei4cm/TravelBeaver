import { useState } from 'react'
import { X } from 'lucide-react'
import type { AuthConfig, UserProfile } from '../types/travel'
import { BrandMark } from './BrandMark'

interface AuthModalProps {
  open: boolean
  required?: boolean
  authConfig: AuthConfig
  currentUser: UserProfile | null
  onClose: () => void
  onAuthenticated: (user: UserProfile) => void
  onSaveAuthConfig: (cfg: AuthConfig) => void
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

interface LocalAccount {
  email: string
  password: string
  name: string
}

const ACCOUNTS_KEY = 'travelbeaver_local_accounts_v1'

function loadAccounts(): LocalAccount[] {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]')
  } catch {
    return []
  }
}

function saveAccounts(list: LocalAccount[]) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list))
  } catch {
    // ignore storage quota errors
  }
}

export function AuthModal({
  open,
  required = false,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  if (!open) return null

  const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('请输入有效的邮箱地址')
      return
    }
    if (password.length < 6) {
      setError('密码至少需要 6 位')
      return
    }

    const accounts = loadAccounts()

    if (mode === 'register') {
      if (accounts.some((a) => a.email === cleanEmail)) {
        setError('该邮箱已注册，请直接登录')
        return
      }
      const displayName = name.trim() || cleanEmail.split('@')[0]
      saveAccounts([...accounts, { email: cleanEmail, password, name: displayName }])
      onAuthenticated({
        id: `local:${cleanEmail}`,
        provider: 'guest',
        name: displayName,
        handle: cleanEmail,
        email: cleanEmail,
        avatarUrl: '',
        mode: 'local',
        signedInAt: new Date().toISOString(),
      })
      resetAndClose()
      return
    }

    const existing = accounts.find((a) => a.email === cleanEmail)
    if (existing && existing.password !== password) {
      setError('邮箱或密码不正确')
      return
    }
    const displayName = existing?.name || cleanEmail.split('@')[0]
    onAuthenticated({
      id: `local:${cleanEmail}`,
      provider: 'guest',
      name: displayName,
      handle: cleanEmail,
      email: cleanEmail,
      avatarUrl: '',
      mode: 'local',
      signedInAt: new Date().toISOString(),
    })
    resetAndClose()
  }

  function resetAndClose() {
    setError('')
    setPassword('')
    onClose()
  }

  function handleOAuth(provider: 'google' | 'github') {
    if (apiBase) {
      window.location.href = `${apiBase}/auth/${provider}/login`
      return
    }
    const label = provider === 'google' ? 'Google 旅人' : 'GitHub 旅人'
    onAuthenticated({
      id: `${provider}:demo`,
      provider,
      name: label,
      handle: provider,
      email: `${provider}@travelbeaver.local`,
      avatarUrl: '',
      mode: 'local',
      signedInAt: new Date().toISOString(),
    })
    resetAndClose()
  }

  return (
    <div
      className={required ? 'auth-gate-screen' : 'modal-backdrop'}
      onClick={required ? undefined : resetAndClose}
    >
      <div
        className="modal-card auth-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'login' ? '登录' : '注册'}
      >
        {!required && (
          <button
            className="icon-btn auth-close-btn"
            onClick={resetAndClose}
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        )}

        <div className="auth-head">
          <BrandMark size={40} />
          <h2 className="auth-title">{mode === 'login' ? '登录海狸旅行' : '创建账号'}</h2>
        </div>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login')
              setError('')
            }}
          >
            登录
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => {
              setMode('register')
              setError('')
            }}
          >
            注册
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <div className="field">
              <label className="field-label" htmlFor="auth-name">
                昵称
              </label>
              <input
                id="auth-name"
                className="input auth-input"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="你的称呼"
              />
            </div>
          )}

          <div className="field">
            <label className="field-label" htmlFor="auth-email">
              邮箱
            </label>
            <input
              id="auth-email"
              className="input auth-input"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                setError('')
              }}
              placeholder="name@example.com"
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="auth-password">
              密码
            </label>
            <input
              id="auth-password"
              className="input auth-input"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                setError('')
              }}
              placeholder={mode === 'login' ? '输入密码' : '至少 6 位'}
            />
          </div>

          {error && <div className="auth-error">{error}</div>}

          <button type="submit" className="btn btn-primary auth-submit" id="btn-auth-submit">
            {mode === 'login' ? '登录' : '注册'}
          </button>
        </form>

        <div className="auth-divider">
          <span>或</span>
        </div>

        <div className="auth-oauth-row">
          <button
            type="button"
            id="auth-choose-google"
            className="auth-oauth-btn"
            onClick={() => handleOAuth('google')}
            aria-label="使用 Google 登录"
          >
            <GoogleIcon />
            <span>Google</span>
          </button>
          <button
            type="button"
            id="auth-choose-github"
            className="auth-oauth-btn"
            onClick={() => handleOAuth('github')}
            aria-label="使用 GitHub 登录"
          >
            <GitHubIcon />
            <span>GitHub</span>
          </button>
        </div>
      </div>
    </div>
  )
}
