import { useEffect, useRef, useState } from 'react'
import {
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
import { LANG_LABELS, MESSAGES, type AppLang } from '../utils/i18n'
import { BrandMark } from './BrandMark'

interface HeaderProps {
  lang: AppLang
  trips: Trip[]
  activeTrip: Trip
  activeView: ActiveView
  user: UserProfile | null
  onChangeLang: (lang: AppLang) => void
  onSelectTrip: (tripId: string) => void
  onChangeView: (view: ActiveView) => void
  onOpenImport: () => void
  onOpenNewTrip: () => void
  onOpenShare: () => void
  onOpenAuth: () => void
  onOpenSettings: () => void
  onSignOut: () => void
}

export function Header({
  lang,
  trips,
  activeTrip,
  activeView,
  user,
  onChangeLang,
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
  const t = MESSAGES[lang]

  const viewItems: { id: ActiveView; label: string; icon: typeof Compass }[] = [
    { id: 'itinerary', label: t.navItinerary, icon: Compass },
    { id: 'explore', label: t.navExplore, icon: Search },
    { id: 'schedule', label: t.navSchedule, icon: CalendarDays },
    { id: 'photos', label: t.navPhotos, icon: Camera },
    { id: 'highlight', label: t.navHighlight, icon: Sparkles },
  ]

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

  function cycleLanguage() {
    const order: AppLang[] = ['zh-CN', 'en', 'ja']
    const next = order[(order.indexOf(lang) + 1) % order.length]
    onChangeLang(next)
  }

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
            <div className="brand-text">
              <div className="brand-name">{t.brandName}</div>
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
                <div className="trip-menu-label">
                  {t.myTrips} ({trips.length})
                </div>
                {trips.map((tripItem) => (
                  <button
                    key={tripItem.id}
                    className={`trip-menu-item ${tripItem.id === activeTrip.id ? 'active' : ''}`}
                    onClick={() => {
                      onSelectTrip(tripItem.id)
                      setTripMenuOpen(false)
                    }}
                  >
                    <img src={tripItem.coverImage} alt={tripItem.title} />
                    <div className="trip-menu-meta">
                      <div className="trip-menu-name">{tripItem.title}</div>
                      <div className="trip-menu-sub">
                        {tripItem.startDate} · {tripItem.days} {t.daysSuffix} · {tripItem.stops.length} {t.statStops}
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
                    <Plus size={14} /> {t.newTrip}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <nav className="view-tabs desktop-view-tabs" aria-label="View navigation">
          {viewItems.map(({ id, label, icon: Icon }) => (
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
            id="btn-lang-switch"
            className="btn btn-ghost btn-sm"
            style={{
              height: 32,
              padding: '0 9px',
              fontSize: 12,
              fontWeight: 600,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
            }}
            onClick={cycleLanguage}
            title="Switch Language / 切换语言 / 言語切替"
          >
            {LANG_LABELS[lang].short}
          </button>

          <button
            id="btn-open-share"
            className="btn btn-secondary btn-sm"
            onClick={onOpenShare}
            title={t.btnCollaborate}
          >
            <Share2 size={14} />
            <span className="hide-xs">{t.btnCollaborate}</span>
          </button>

          <button
            id="btn-open-maps-import"
            className="btn btn-primary btn-sm"
            onClick={onOpenImport}
          >
            <MapPinPlus size={14} />
            <span className="hide-xs">{t.btnImportPlaces}</span>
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
                          ? 'Google'
                          : user.provider === 'github'
                            ? 'GitHub'
                            : user.provider === 'wechat'
                              ? 'WeChat'
                              : 'Local'}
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
                    <LogIn size={15} /> {t.switchAccount}
                  </button>
                  <button
                    className="user-menu-action"
                    onClick={() => {
                      setUserMenuOpen(false)
                      onOpenSettings()
                    }}
                  >
                    <Settings size={15} /> {t.settings}
                  </button>
                  <button
                    className="user-menu-action"
                    style={{ color: '#a32e22' }}
                    onClick={() => {
                      setUserMenuOpen(false)
                      onSignOut()
                    }}
                  >
                    <LogOut size={15} /> {t.logout}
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
              <LogIn size={14} /> {t.btnLogin}
            </button>
          )}
        </div>
      </header>

      {/* Mobile bottom tab bar */}
      <nav className="mobile-view-bar" aria-label="Mobile view navigation">
        {viewItems.map(({ id, label, icon: Icon }) => (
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
