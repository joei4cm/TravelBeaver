import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calendar, CheckCircle2, MapPin, Users } from 'lucide-react'
import { AuthModal } from './components/AuthModal'
import { ExploreView } from './components/ExploreView'
import { Header } from './components/Header'
import { HighlightReelView } from './components/HighlightReelView'
import { ItineraryView } from './components/ItineraryView'
import { MapsImportModal } from './components/MapsImportModal'
import { MonthCalendarView } from './components/MonthCalendarView'
import { NewTripModal } from './components/NewTripModal'
import { PhotosView } from './components/PhotosView'
import { SettingsModal } from './components/SettingsModal'
import { StopModal } from './components/StopModal'
import { WeekCalendarView } from './components/WeekCalendarView'
import { SEED_PHOTOS, SEED_TRIPS } from './data/seedTrips'
import type {
  ActiveView,
  AuthConfig,
  ExplorePlace,
  MapEngine,
  ToastMessage,
  TravelMode,
  TravelPhoto,
  TravelStop,
  Trip,
  UserProfile,
} from './types/travel'
import { addDays, computeTripStats, formatCurrency } from './utils/format'
import {
  deleteStoredPhoto,
  getAllStoredPhotos,
  saveStoredPhoto,
} from './utils/photoDb'
import {
  loadAuthConfig,
  loadSession,
  loadUserTrips,
  saveAuthConfig,
  saveSession,
  saveUserTrips,
} from './utils/storage'

const GUEST_USER_ID = 'guest:default'

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() => loadSession())
  const [authConfig, setAuthConfig] = useState<AuthConfig>(() => loadAuthConfig())
  const activeUserId = user?.id || GUEST_USER_ID

  const [trips, setTrips] = useState<Trip[]>(() => loadUserTrips(activeUserId))
  const [activeTripId, setActiveTripId] = useState<string>(() => trips[0]?.id || SEED_TRIPS[0].id)
  const [activeView, setActiveView] = useState<ActiveView>('itinerary')
  const [activeDay, setActiveDay] = useState<number | 'all'>('all')
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null)
  const [mapEngine, setMapEngine] = useState<MapEngine>('osm')
  const [travelMode, setTravelMode] = useState<TravelMode>('driving')
  const [photos, setPhotos] = useState<TravelPhoto[]>(SEED_PHOTOS)

  // Modals
  const [authOpen, setAuthOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [newTripOpen, setNewTripOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [stopModalOpen, setStopModalOpen] = useState(false)
  const [editingStop, setEditingStop] = useState<TravelStop | null>(null)
  const [defaultStopDay, setDefaultStopDay] = useState(0)

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  const notify = useCallback(
    (message: string, type: ToastMessage['type'] = 'info') => {
      const id = `${Date.now()}-${Math.random()}`
      setToasts((prev) => [...prev.slice(-2), { id, type, message }])
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id))
      }, 3000)
    },
    [],
  )

  // Handle Cloudflare Worker OAuth redirect callback (#auth_token=...)
  useEffect(() => {
    const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
    const hash = window.location.hash
    if (!apiBase || !hash.includes('auth_token=')) return
    const match = hash.match(/auth_token=([^&]+)/)
    if (!match) return
    const token = decodeURIComponent(match[1])
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    localStorage.setItem('travelbeaver_cf_token', token)
    fetch(`${apiBase}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) {
          saveSession({ ...data.user, signedInAt: new Date().toISOString() })
          setUser({ ...data.user, signedInAt: new Date().toISOString() })
          notify(`已通过 ${data.user.provider === 'google' ? 'Google' : 'GitHub'} 授权登录`, 'success')
        }
      })
      .catch(() => {})
  }, [notify])

  // Load user-uploaded photos from IndexedDB on mount
  useEffect(() => {
    getAllStoredPhotos().then((stored) => {
      if (stored.length > 0) {
        setPhotos([...stored, ...SEED_PHOTOS])
      }
    })
  }, [])

  // Reload trips whenever signed-in user switches
  useEffect(() => {
    const loaded = loadUserTrips(activeUserId)
    setTrips(loaded)
    setActiveTripId(loaded[0]?.id || SEED_TRIPS[0].id)
    setActiveDay('all')
    setSelectedStopId(null)
  }, [activeUserId])

  // Persist trips automatically
  useEffect(() => {
    saveUserTrips(activeUserId, trips)
  }, [activeUserId, trips])

  const activeTrip = useMemo(
    () => trips.find((t) => t.id === activeTripId) || trips[0],
    [trips, activeTripId],
  )

  const stats = useMemo(() => computeTripStats(activeTrip), [activeTrip])

  function updateActiveTrip(updater: (trip: Trip) => Trip) {
    setTrips((prev) =>
      prev.map((t) =>
        t.id === activeTrip.id
          ? { ...updater(t), updatedAt: new Date().toISOString() }
          : t,
      ),
    )
  }

  function handleSaveStop(stop: TravelStop) {
    updateActiveTrip((t) => {
      const exists = t.stops.some((s) => s.id === stop.id)
      const stops = exists
        ? t.stops.map((s) => (s.id === stop.id ? stop : s))
        : [...t.stops, stop]
      return { ...t, stops }
    })
    setSelectedStopId(stop.id)
    notify(`已保存「${stop.title}」`, 'success')
  }

  function handleDeleteStop(stopId: string) {
    updateActiveTrip((t) => ({
      ...t,
      stops: t.stops.filter((s) => s.id !== stopId),
    }))
    if (selectedStopId === stopId) setSelectedStopId(null)
    notify('已从行程中移除地点', 'info')
  }

  function handleToggleDone(stopId: string) {
    updateActiveTrip((t) => ({
      ...t,
      stops: t.stops.map((s) =>
        s.id === stopId
          ? { ...s, status: s.status === 'done' ? 'planned' : 'done' }
          : s,
      ),
    }))
  }

  function handleReorderStops(dayIndex: number, fromId: string, toId: string) {
    updateActiveTrip((t) => {
      const dayStops = t.stops
        .filter((s) => s.dayIndex === dayIndex)
        .sort((a, b) => a.order - b.order)
      const fromIdx = dayStops.findIndex((s) => s.id === fromId)
      const toIdx = dayStops.findIndex((s) => s.id === toId)
      if (fromIdx === -1 || toIdx === -1) return t
      const [moved] = dayStops.splice(fromIdx, 1)
      dayStops.splice(toIdx, 0, moved)
      const orderMap = new Map(dayStops.map((s, idx) => [s.id, idx]))
      return {
        ...t,
        stops: t.stops.map((s) =>
          orderMap.has(s.id) ? { ...s, order: orderMap.get(s.id)! } : s,
        ),
      }
    })
    notify('已调整当天游览顺序', 'success')
  }

  function handleMoveStopCalendar(stopId: string, newDayIndex: number, newStartTime: string) {
    updateActiveTrip((t) => ({
      ...t,
      stops: t.stops.map((s) =>
        s.id === stopId
          ? { ...s, dayIndex: newDayIndex, startTime: newStartTime }
          : s,
      ),
    }))
    notify(`已移动至 Day ${newDayIndex + 1} · ${newStartTime}`, 'success')
  }

  function handleAppendStops(newStops: TravelStop[], extraDaysNeeded: number) {
    updateActiveTrip((t) => ({
      ...t,
      days: t.days + extraDaysNeeded,
      stops: [...t.stops, ...newStops],
    }))
    setActiveView('itinerary')
    setActiveDay('all')
    notify(`已智能排期并追加 ${newStops.length} 处地点`, 'success')
  }

  function handleCreateTripFromImport(
    title: string,
    region: string,
    days: number,
    coverImage: string,
    stops: TravelStop[],
  ) {
    const newTrip: Trip = {
      id: `trip-${Date.now().toString(36)}`,
      title,
      subtitle: `基于 ${stops.length} 个 Google Maps 地点智能生成的路线手帐。`,
      region,
      startDate: new Date().toISOString().slice(0, 10),
      days,
      coverImage,
      currency: 'JPY',
      travelers: 2,
      tags: ['Google Maps 导入', '智能路线'],
      stops,
      updatedAt: new Date().toISOString(),
    }
    setTrips((prev) => [newTrip, ...prev])
    setActiveTripId(newTrip.id)
    setActiveView('itinerary')
    setActiveDay('all')
    notify(`已创建「${title}」并规划 ${stops.length} 处地点`, 'success')
  }

  async function handleUploadPhoto(photo: TravelPhoto) {
    await saveStoredPhoto(photo)
    setPhotos((prev) => [photo, ...prev])
    notify('照片已保存至旅途相册与集锦', 'success')
  }

  async function handleDeletePhoto(photoId: string) {
    await deleteStoredPhoto(photoId)
    setPhotos((prev) => prev.filter((p) => p.id !== photoId))
    notify('已删除照片', 'info')
  }

  function handleAuthenticated(profile: UserProfile) {
    saveSession(profile)
    setUser(profile)
    notify(`欢迎回来，${profile.name}`, 'success')
  }

  function handleSignOut() {
    saveSession(null)
    setUser(null)
    notify('已切换回访客手帐空间', 'info')
  }

  return (
    <div className="app-shell">
      <Header
        trips={trips}
        activeTrip={activeTrip}
        activeView={activeView}
        user={user}
        onSelectTrip={(id) => {
          setActiveTripId(id)
          setActiveDay('all')
          setSelectedStopId(null)
        }}
        onChangeView={setActiveView}
        onOpenImport={() => setImportOpen(true)}
        onOpenNewTrip={() => setNewTripOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onSignOut={handleSignOut}
      />

      <main className="main-area">
        {/* Contextual editorial trip header strip (hidden on Highlight magazine view) */}
        {activeView !== 'highlight' && (
          <section className="trip-strip">
            <div>
              <div className="trip-strip-eyebrow">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={13} /> {activeTrip.region}
                </span>
                <span>·</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} className="tabular-nums">
                  <Calendar size={13} /> {activeTrip.startDate} —{' '}
                  {addDays(activeTrip.startDate, activeTrip.days - 1)}（{activeTrip.days} 天）
                </span>
                <span>·</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Users size={13} /> {activeTrip.travelers} 人
                </span>
              </div>
              <h1 className="trip-strip-title">{activeTrip.title}</h1>
            </div>

            <div className="trip-strip-stats">
              <div className="stat-mini">
                <span className="stat-mini-value tabular-nums">{stats.totalStops}</span>
                <span className="stat-mini-label">地点</span>
              </div>
              <div className="stat-mini">
                <span className="stat-mini-value tabular-nums">{stats.totalKm} km</span>
                <span className="stat-mini-label">预计里程</span>
              </div>
              <div className="stat-mini">
                <span className="stat-mini-value tabular-nums">
                  {formatCurrency(stats.totalBudget, activeTrip.currency)}
                </span>
                <span className="stat-mini-label">预估预算</span>
              </div>
              <div className="progress-bar-wrap">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 11,
                    color: 'var(--ink-muted)',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <CheckCircle2 size={11.5} style={{ color: 'var(--accent-pine)' }} />
                    完成进度
                  </span>
                  <span className="tabular-nums">{stats.progressPct}%</span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${stats.progressPct}%` }}
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        {activeView === 'itinerary' && (
          <ItineraryView
            trip={activeTrip}
            activeDay={activeDay}
            selectedStopId={selectedStopId}
            mapEngine={mapEngine}
            travelMode={travelMode}
            onChangeMapEngine={setMapEngine}
            onChangeTravelMode={setTravelMode}
            onChangeDay={setActiveDay}
            onSelectStop={setSelectedStopId}
            onToggleDone={handleToggleDone}
            onEditStop={(stop) => {
              setEditingStop(stop)
              setDefaultStopDay(stop.dayIndex)
              setStopModalOpen(true)
            }}
            onAddStop={(dayIdx) => {
              setEditingStop(null)
              setDefaultStopDay(dayIdx)
              setStopModalOpen(true)
            }}
            onReorderStops={handleReorderStops}
            onOpenImport={() => setImportOpen(true)}
          />
        )}

        {activeView === 'explore' && (
          <ExploreView
            trip={activeTrip}
            mapEngine={mapEngine}
            travelMode={travelMode}
            onChangeMapEngine={setMapEngine}
            onChangeTravelMode={setTravelMode}
            onAddPlaceToTrip={(place: ExplorePlace, dayIdx: number) => {
              const existingCount = activeTrip.stops.filter((s) => s.dayIndex === dayIdx).length
              const newStop: TravelStop = {
                id: `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                dayIndex: dayIdx,
                order: existingCount,
                title: place.title,
                subtitle: place.subtitle,
                category: place.category,
                status: 'planned',
                lat: place.lat,
                lng: place.lng,
                address: place.address,
                startTime: `${String(Math.min(20, 9 + existingCount * 2)).padStart(2, '0')}:00`,
                durationMinutes: place.category === 'food' ? 75 : 90,
                cost: 0,
                currency: activeTrip.currency,
                notes: place.notes,
                googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`,
                source: 'manual',
              }
              handleSaveStop(newStop)
              notify(`已将「${place.title}」加入 Day ${dayIdx + 1}`, 'success')
            }}
            onNotify={notify}
          />
        )}

        {activeView === 'week' && (
          <WeekCalendarView
            trip={activeTrip}
            onEditStop={(stop) => {
              setEditingStop(stop)
              setDefaultStopDay(stop.dayIndex)
              setStopModalOpen(true)
            }}
            onAddStop={(dayIdx) => {
              setEditingStop(null)
              setDefaultStopDay(dayIdx)
              setStopModalOpen(true)
            }}
            onMoveStop={handleMoveStopCalendar}
          />
        )}

        {activeView === 'month' && (
          <MonthCalendarView
            trip={activeTrip}
            onJumpToDay={(dayIdx) => {
              setActiveDay(dayIdx)
              setActiveView('itinerary')
            }}
          />
        )}

        {activeView === 'photos' && (
          <PhotosView
            trip={activeTrip}
            photos={photos}
            onUploadPhoto={handleUploadPhoto}
            onDeletePhoto={handleDeletePhoto}
          />
        )}

        {activeView === 'highlight' && (
          <HighlightReelView
            trip={activeTrip}
            photos={photos}
            user={user}
            onNotify={(msg, type) => notify(msg, type)}
          />
        )}
      </main>

      {/* Modals */}
      <AuthModal
        open={authOpen}
        authConfig={authConfig}
        currentUser={user}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
        onSaveAuthConfig={(cfg) => {
          setAuthConfig(cfg)
          saveAuthConfig(cfg)
          notify('已绑定 Google OAuth Client ID，请点击官方按钮授权登录', 'success')
        }}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <MapsImportModal
        open={importOpen}
        activeTrip={activeTrip}
        onClose={() => setImportOpen(false)}
        onAppendStops={handleAppendStops}
        onCreateTripFromImport={handleCreateTripFromImport}
      />

      <StopModal
        open={stopModalOpen}
        trip={activeTrip}
        editingStop={editingStop}
        defaultDayIndex={defaultStopDay}
        onClose={() => setStopModalOpen(false)}
        onSave={handleSaveStop}
        onDelete={handleDeleteStop}
      />

      <NewTripModal
        open={newTripOpen}
        onClose={() => setNewTripOpen(false)}
        onCreate={(trip) => {
          setTrips((prev) => [trip, ...prev])
          setActiveTripId(trip.id)
          setActiveView('itinerary')
          setActiveDay('all')
          notify(`已创建新行程「${trip.title}」`, 'success')
        }}
      />

      <SettingsModal
        open={settingsOpen}
        authConfig={authConfig}
        trips={trips}
        onClose={() => setSettingsOpen(false)}
        onSaveAuthConfig={(cfg) => {
          setAuthConfig(cfg)
          saveAuthConfig(cfg)
          notify('偏好设置已保存', 'success')
        }}
        onImportBackup={(restored) => {
          setTrips(restored)
          setActiveTripId(restored[0].id)
          notify(`已恢复 ${restored.length} 份旅行计划`, 'success')
        }}
        onResetDemo={() => {
          const fresh = structuredClone(SEED_TRIPS)
          setTrips(fresh)
          setActiveTripId(fresh[0].id)
          setActiveDay('all')
          notify('已重置为精选示例行程', 'info')
        }}
      />

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.type}`}>
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
