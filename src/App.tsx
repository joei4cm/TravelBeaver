import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calendar, CheckCircle2, MapPin, Users } from 'lucide-react'
import { AiAssistantDrawer } from './components/AiAssistantDrawer'
import { AuthModal } from './components/AuthModal'
import { ExploreView } from './components/ExploreView'
import { Header } from './components/Header'
import { HighlightReelView } from './components/HighlightReelView'
import { ItineraryView } from './components/ItineraryView'
import { MapsImportModal } from './components/MapsImportModal'
import { NewTripModal } from './components/NewTripModal'
import { PhotosView } from './components/PhotosView'
import { ScheduleView } from './components/ScheduleView'
import { SettingsModal } from './components/SettingsModal'
import { ShareModal } from './components/ShareModal'
import { StopModal } from './components/StopModal'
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
import {
  deleteCloudPhoto,
  fetchCloudWorkspace,
  fetchSharedTrip,
  isCloudEnabled,
  joinSharedTrip,
  uploadCloudPhoto,
  upsertCloudTrip,
} from './utils/cloudApi'
import { addDays, computeTripStats, formatCurrency } from './utils/format'
import { loadLanguage, MESSAGES, saveLanguage, type AppLang } from './utils/i18n'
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
  const [activeDay, setActiveDay] = useState<number | 'all' | 'draft'>('all')
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null)
  const [lang, setLang] = useState<AppLang>(() => loadLanguage())
  const [mapEngine, setMapEngine] = useState<MapEngine>('google')
  const [travelMode, setTravelMode] = useState<TravelMode>('transit')
  const [photos, setPhotos] = useState<TravelPhoto[]>(SEED_PHOTOS)
  const t = MESSAGES[lang]

  const handleChangeLang = useCallback((nextLang: AppLang) => {
    setLang(nextLang)
    saveLanguage(nextLang)
    document.documentElement.lang = nextLang
    document.title =
      nextLang === 'en'
        ? 'TravelBeaver — Editorial Travel Planner & Highlight Journal'
        : nextLang === 'ja'
          ? 'ビーバー旅 TravelBeaver — 上質な旅行プラン・思い出アルバム'
          : '海狸旅行 TravelBeaver — 优雅的旅行计划与集锦手帐'
  }, [])

  // Modals
  const [authOpen, setAuthOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [newTripOpen, setNewTripOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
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
          notify(
            `已通过 ${data.user.provider === 'google' ? 'Google' : 'GitHub'} 授权登录`,
            'success',
          )
        }
      })
      .catch(() => {})
  }, [notify])

  // Load encrypted cloud trips & R2 photos when authenticated with OAuth
  useEffect(() => {
    if (!isCloudEnabled() || user?.mode !== 'oauth') return
    fetchCloudWorkspace().then((cloud) => {
      if (!cloud) return
      if (cloud.trips.length > 0) {
        setTrips(cloud.trips)
        setActiveTripId(cloud.trips[0].id)
      }
      if (cloud.photos.length > 0) {
        setPhotos((prev) => {
          const existingIds = new Set(cloud.photos.map((p) => p.id))
          return [...cloud.photos, ...prev.filter((p) => !existingIds.has(p.id))]
        })
      }
    })
  }, [user])

  // Handle incoming collaboration link (#share=<token>)
  useEffect(() => {
    const hash = window.location.hash
    if (!hash.includes('share=')) return
    const match = hash.match(/share=([^&]+)/)
    if (!match) return
    const shareToken = decodeURIComponent(match[1])
    window.history.replaceState(null, '', window.location.pathname + window.location.search)

    if (isCloudEnabled() && user?.mode === 'oauth') {
      joinSharedTrip(shareToken).then(async (joined) => {
        if (!joined?.ok) {
          notify('协作链接无效或已过期', 'warning')
          return
        }
        const cloud = await fetchCloudWorkspace()
        if (cloud?.trips.length) {
          setTrips(cloud.trips)
          setActiveTripId(joined.tripId)
        }
        notify('已加入协作行程，修改将自动加密同步', 'success')
      })
    } else {
      fetchSharedTrip(shareToken).then((preview) => {
        if (!preview?.trip) {
          notify('协作链接无效或无法读取', 'warning')
          return
        }
        setTrips((prev) => [preview.trip, ...prev.filter((t) => t.id !== preview.trip.id)])
        setActiveTripId(preview.trip.id)
        if (preview.photos?.length) {
          setPhotos((prev) => [...preview.photos, ...prev])
        }
        notify(`正在预览「${preview.trip.title}」，登录后可参与协作编辑`, 'info')
      })
    }
  }, [user, notify])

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
      prev.map((t) => {
        if (t.id !== activeTrip.id) return t
        const next = { ...updater(t), updatedAt: new Date().toISOString() }
        if (isCloudEnabled() && user?.mode === 'oauth') {
          upsertCloudTrip(next).catch(() => {})
        }
        return next
      }),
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
    if (isCloudEnabled() && user?.mode === 'oauth') {
      const cloudPhoto = await uploadCloudPhoto(activeTrip.id, {
        id: photo.id,
        dayIndex: photo.dayIndex,
        stopId: photo.stopId,
        caption: photo.caption,
        mood: photo.mood,
        takenAt: photo.takenAt,
        dataUrl: photo.url,
        width: photo.width,
        height: photo.height,
      })
      if (cloudPhoto) {
        setPhotos((prev) => [cloudPhoto, ...prev])
        notify('照片已加密上传至 Cloudflare R2 云相册', 'success')
        return
      }
    }
    await saveStoredPhoto(photo)
    setPhotos((prev) => [photo, ...prev])
    notify('照片已保存至本地旅途相册与集锦', 'success')
  }

  async function handleDeletePhoto(photoId: string) {
    if (isCloudEnabled() && user?.mode === 'oauth') {
      await deleteCloudPhoto(photoId).catch(() => {})
    }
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
    setSettingsOpen(false)
    notify('已退出登录', 'info')
  }

  // Require authentication before accessing workspace, settings, or AI planning
  if (!user) {
    return (
      <div className="app-shell">
        <AuthModal
          open
          required
          authConfig={authConfig}
          currentUser={null}
          onClose={() => {}}
          onAuthenticated={handleAuthenticated}
          onSaveAuthConfig={(cfg) => {
            saveAuthConfig(cfg)
            setAuthConfig(cfg)
          }}
          onOpenSettings={() => {}}
        />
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

  return (
    <div className="app-shell">
      <Header
        lang={lang}
        trips={trips}
        activeTrip={activeTrip}
        activeView={activeView}
        user={user}
        onChangeLang={handleChangeLang}
        onSelectTrip={(id) => {
          setActiveTripId(id)
          setActiveDay('all')
          setSelectedStopId(null)
        }}
        onChangeView={setActiveView}
        onOpenImport={() => setImportOpen(true)}
        onOpenNewTrip={() => setNewTripOpen(true)}
        onOpenShare={() => setShareOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onSignOut={handleSignOut}
      />

      <main className="main-area">
        {/* Contextual editorial trip header strip (hidden on Highlight magazine view) */}
        {activeView !== 'highlight' && (
          <section className="trip-strip">
            <div className="trip-strip-lead">
              <img
                src={activeTrip.coverImage}
                alt={activeTrip.title}
                className="trip-strip-thumb"
              />
              <div>
                <div className="trip-strip-eyebrow">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <MapPin size={13} /> {activeTrip.region}
                  </span>
                  <span>·</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} className="tabular-nums">
                    <Calendar size={13} /> {activeTrip.startDate} —{' '}
                    {addDays(activeTrip.startDate, activeTrip.days - 1)}（{activeTrip.days} {t.daysSuffix}）
                  </span>
                  <span>·</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Users size={13} /> {activeTrip.travelers} {t.peopleSuffix}
                  </span>
                </div>
                <h1 className="trip-strip-title">{activeTrip.title}</h1>
              </div>
            </div>

            <div className="trip-strip-stats">
              <div className="stat-mini">
                <span className="stat-mini-value tabular-nums">{stats.totalStops}</span>
                <span className="stat-mini-label">{t.statStops}</span>
              </div>
              <div className="stat-mini">
                <span className="stat-mini-value tabular-nums">{stats.totalKm} km</span>
                <span className="stat-mini-label">{t.statDistance}</span>
              </div>
              <div className="stat-mini">
                <span className="stat-mini-value tabular-nums">
                  {formatCurrency(stats.totalBudget, activeTrip.currency)}
                </span>
                <span className="stat-mini-label">{t.statBudget}</span>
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
                    {t.statProgress}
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
            lang={lang}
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
            onQuickAddPlace={(place, dayIdx) => {
              const targetDay = dayIdx
              const nextOrder = activeTrip.stops.filter((s) =>
                targetDay < 0 ? s.dayIndex < 0 : s.dayIndex === targetDay,
              ).length
              const newStop: TravelStop = {
                id: `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                dayIndex: targetDay,
                order: nextOrder,
                title: place.title,
                subtitle: place.subtitle,
                category: place.category,
                status: targetDay < 0 ? 'draft' : 'planned',
                lat: place.lat,
                lng: place.lng,
                address: place.address,
                startTime: `${String(Math.min(20, 9 + nextOrder * 2)).padStart(2, '0')}:00`,
                durationMinutes:
                  place.category === 'food' ? 75 : place.category === 'cafe' ? 60 : 90,
                cost: 0,
                currency: activeTrip.currency,
                notes: place.notes,
                googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`,
                source: 'manual',
              }
              handleSaveStop(newStop)
              notify(
                targetDay < 0
                  ? `已快速加入想去清单「${place.title}」`
                  : `已快速加入 Day ${targetDay + 1}「${place.title}」`,
                'success',
              )
            }}
            onMoveStopToDay={(stopId, newDayIdx) => {
              updateActiveTrip((t) => ({
                ...t,
                stops: t.stops.map((s) =>
                  s.id === stopId
                    ? {
                        ...s,
                        dayIndex: newDayIdx,
                        status: newDayIdx < 0 ? 'draft' : s.status === 'draft' ? 'planned' : s.status,
                      }
                    : s,
                ),
              }))
              notify(
                newDayIdx < 0 ? '已移至「想去清单」' : `已移动至 Day ${newDayIdx + 1}`,
                'success',
              )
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
              const existingCount = activeTrip.stops.filter((s) =>
                dayIdx < 0 ? s.dayIndex < 0 : s.dayIndex === dayIdx,
              ).length
              const newStop: TravelStop = {
                id: `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                dayIndex: dayIdx,
                order: existingCount,
                title: place.title,
                subtitle: place.subtitle,
                category: place.category,
                status: dayIdx < 0 ? 'draft' : 'planned',
                lat: place.lat,
                lng: place.lng,
                address: place.address,
                startTime: `${String(Math.min(20, 9 + existingCount * 2)).padStart(2, '0')}:00`,
                durationMinutes:
                  place.category === 'food' ? 75 : place.category === 'cafe' ? 60 : 90,
                cost: 0,
                currency: activeTrip.currency,
                notes: place.notes,
                googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`,
                source: 'manual',
              }
              handleSaveStop(newStop)
              notify(
                dayIdx < 0
                  ? `已加入想去清单「${place.title}」`
                  : `已将「${place.title}」加入 Day ${dayIdx + 1}`,
                'success',
              )
            }}
            onNotify={notify}
          />
        )}

        {activeView === 'schedule' && (
          <ScheduleView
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
            onJumpToItineraryDay={(dayIdx) => {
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

      <ShareModal
        open={shareOpen}
        trip={activeTrip}
        user={user}
        onClose={() => setShareOpen(false)}
        onOpenAuth={() => setAuthOpen(true)}
        onNotify={notify}
      />

      <SettingsModal
        open={settingsOpen}
        lang={lang}
        trips={trips}
        onClose={() => setSettingsOpen(false)}
        onChangeLang={handleChangeLang}
        onSaved={() => notify(lang === 'en' ? 'Settings saved' : lang === 'ja' ? '設定を保存しました' : '偏好设置已保存', 'success')}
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

      {activeTrip && (
        <AiAssistantDrawer
          activeTrip={activeTrip}
          onOpenSettings={() => setSettingsOpen(true)}
          onCreateTrip={(newTrip) => {
            setTrips((prev) => [newTrip, ...prev])
            setActiveTripId(newTrip.id)
            setActiveDay('all')
            setActiveView('itinerary')
            notify(`已创建并切换至「${newTrip.title}」`, 'success')
            if (isCloudEnabled() && user?.mode === 'oauth') {
              upsertCloudTrip(newTrip).catch(() => {})
            }
          }}
          onApplyChanges={(changes) => {
            updateActiveTrip((trip) => {
              let stops = [...trip.stops]
              for (const ch of changes) {
                if (ch.type === 'add_stop') {
                  const newStop: TravelStop = {
                    id: `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                    dayIndex: ch.dayIndex,
                    order: stops.filter((s) => s.dayIndex === ch.dayIndex).length,
                    title: ch.place.title,
                    subtitle: ch.place.subtitle,
                    category: ch.place.category,
                    status: 'planned',
                    lat: ch.place.lat,
                    lng: ch.place.lng,
                    address: ch.place.address,
                    startTime: ch.startTime,
                    durationMinutes: ch.durationMinutes,
                    notes: ch.notes || ch.place.notes,
                    source: 'google_maps',
                  }
                  stops.push(newStop)
                } else if (ch.type === 'move_stop') {
                  stops = stops.map((s) =>
                    s.id === ch.stopId
                      ? {
                          ...s,
                          dayIndex: ch.targetDayIndex,
                          startTime: ch.startTime || s.startTime,
                        }
                      : s,
                  )
                } else if (ch.type === 'remove_stop') {
                  stops = stops.filter((s) => s.id !== ch.stopId)
                }
              }
              return { ...trip, stops, updatedAt: new Date().toISOString() }
            })
            notify(`已应用 ${changes.length} 项 AI 规划变更`, 'success')
          }}
        />
      )}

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
