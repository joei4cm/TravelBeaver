import { useEffect, useRef, useState } from 'react'
import {
  Calendar,
  CalendarDays,
  ChevronDown,
  Camera,
  Compass,
  LogIn,
  LogOut,
  MapPinPlus,
  Plus,
  Search,
  Settings,
  Share2,
  Sparkles,
} from 'lucide-react'
import type { ActiveView, Trip, UserProfile } from '../types/travel'
import { BrandMark } from './BrandMark'

interface HeaderProps {
  trips: Trip[]
  activeTrip: Trip
  activeView: ActiveView
  user: UserProfile | null
  onSelectTrip: (tripId: string) => void
  onChangeView: (view: ActiveView) => void
  onOpenImport: () => void
  onOpenNewTrip: () => void
  onOpenShare: () => void
  onOpenAuth: () => void
  onOpenSettings: () => void
  onSignOut: () => void
}

const VIEW_ITEMS: { id: ActiveView; label: string; icon: typeof Compass }[] = [
  { id: 'itinerary', label: '行程与地图', icon: Compass },
  { id: 'explore', label: '发现探索', icon: Search },
  { id: 'week', label: '周历视图', icon: CalendarDays },
  { id: 'month', label: '月历视图', icon: Calendar },
  { id: 'photos', label: '旅途相册', icon: Camera },
  { id: 'highlight', label: '旅行集锦', icon: Sparkles },
]

export function Header({
  trips,
  activeTrip,
  activeView,
  user,
  onSelectTrip,
  onChangeView,
  onOpenImport,
  onOpenNewTrip,
  onOpenShare,
  onOpenAuth,
  onOpenSettings,
  onSignOut,
}: HeaderProps) {
  const [tripMenuOpen, setTripMenuOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const tripMenuRef = useRef<HTMLDivElement>(null)
  const userMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (tripMenuRef.current && !tripMenuRef.current.contains(e.target as Node)) {
        setTripMenuOpen(false)
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  return (
    <>
      <header className="top-header">
        <div className="header-left">
          <button
            className="brand-btn"
            onClick={() => onChangeView('itinerary')}
            id="brand-home-btn"
          >
            <BrandMark size={32} />
            <div>
              <div className="brand-name">海狸旅行</div>
              <div className="brand-sub">TravelBeaver</div>
            </div>
          </button>

          <div className="header-divider" />

          <div className="trip-switcher" ref={tripMenuRef}>
            <button
              className="trip-switcher-btn"
              onClick={() => setTripMenuOpen((v) => !v)}
              aria-expanded={tripMenuOpen}
              id="trip-switcher-btn"
            >
              <img
                src={activeTrip.coverImage}
                alt={activeTrip.title}
                className="trip-switcher-thumb"
              />
              <span className="trip-switcher-title">{activeTrip.title}</span>
              <ChevronDown size={14} style={{ opacity: 0.65, flexShrink: 0 }} />
            </button>

            {tripMenuOpen && (
              <div className="trip-menu" role="menu">
                <div className="trip-menu-label">我的旅行计划 ({trips.length})</div>
                {trips.map((t) => (
                  <button
                    key={t.id}
                    className={`trip-menu-item ${t.id === activeTrip.id ? 'active' : ''}`}
                    onClick={() => {
                      onSelectTrip(t.id)
                      setTripMenuOpen(false)
                    }}
                  >
                    <img src={t.coverImage} alt={t.title} />
                    <div className="trip-menu-meta">
                      <div className="trip-menu-name">{t.title}</div>
                      <div className="trip-menu-sub">
                        {t.startDate} · {t.days} 天 · {t.stops.length} 处地点
                      </div>
                    </div>
                  </button>
                ))}
                <div className="trip-menu-footer">
                  <button
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%', justifyContent: 'center' }}
                    onClick={() => {
                      setTripMenuOpen(false)
                      onOpenNewTrip()
                    }}
                  >
                    <Plus size={14} /> 新建空白行程
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <nav className="view-tabs desktop-view-tabs" aria-label="视图切换">
          {VIEW_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              id={`nav-tab-${id}`}
              className={`view-tab ${activeView === id ? 'active' : ''}`}
              onClick={() => onChangeView(id)}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="header-right">
          <button
            id="btn-open-share"
            className="btn btn-secondary btn-sm"
            onClick={onOpenShare}
            title="分享与多人协作"
          >
            <Share2 size={14} />
            <span className="hide-xs">协作</span>
          </button>

          <button
            id="btn-open-maps-import"
            className="btn btn-primary btn-sm"
            onClick={onOpenImport}
          >
            <MapPinPlus size={14} />
            <span className="hide-xs">导入地点</span>
          </button>

          {user ? (
            <div className="user-menu-wrap" ref={userMenuRef}>
              <button
                id="user-profile-btn"
                className="user-pill"
                onClick={() => setUserMenuOpen((v) => !v)}
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="user-avatar"
                  />
                ) : (
                  <span className="user-avatar">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="user-name">{user.name}</span>
              </button>

              {userMenuOpen && (
                <div className="user-menu">
                  <div className="user-menu-head">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.name}
                        className="user-avatar"
                        style={{ width: 38, height: 38 }}
                      />
                    ) : (
                      <span
                        className="user-avatar"
                        style={{ width: 38, height: 38, fontSize: 15 }}
                      >
                        {user.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{user.name}</div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--ink-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {user.email}
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--accent-pine)', marginTop: 2 }}>
                        {user.provider === 'google'
                          ? 'Gmail 账号已连接'
                          : user.provider === 'github'
                            ? 'GitHub 账号已连接'
                            : '本地旅人模式'}
                      </div>
                    </div>
                  </div>
                  <button
                    className="user-menu-action"
                    onClick={() => {
                      setUserMenuOpen(false)
                      onOpenAuth()
                    }}
                  >
                    <LogIn size={15} /> 切换 Gmail / GitHub 账号
                  </button>
                  <button
                    className="user-menu-action"
                    onClick={() => {
                      setUserMenuOpen(false)
                      onOpenSettings()
                    }}
                  >
                    <Settings size={15} /> 偏好设置与数据备份
                  </button>
                  <button
                    className="user-menu-action"
                    style={{ color: '#a32e22' }}
                    onClick={() => {
                      setUserMenuOpen(false)
                      onSignOut()
                    }}
                  >
                    <LogOut size={15} /> 退出登录
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              id="btn-sign-in"
              className="btn btn-secondary btn-sm"
              onClick={onOpenAuth}
            >
              <LogIn size={14} /> 登录
            </button>
          )}
        </div>
      </header>

      {/* Mobile bottom tab bar */}
      <nav className="mobile-view-bar" aria-label="移动端视图切换">
        {VIEW_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`mobile-view-btn ${activeView === id ? 'active' : ''}`}
            onClick={() => onChangeView(id)}
          >
            <Icon size={18} />
            <span>{label.replace('与地图', '').replace('视图', '')}</span>
          </button>
        ))}
      </nav>
    </>
  )
}
