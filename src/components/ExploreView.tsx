import { useEffect, useMemo, useState } from 'react'
import {
  Bike,
  Car,
  Compass,
  ExternalLink,
  Footprints,
  MapPin,
  Navigation,
  Plus,
  Search,
  Sparkles,
  Star,
  TrainFront,
  Utensils,
} from 'lucide-react'
import type {
  AudienceTag,
  ExplorePlace,
  MapEngine,
  PlaceCategory,
  RouteResult,
  TravelMode,
  TravelStop,
  Trip,
} from '../types/travel'
import { addDays, CATEGORY_META, haversineKm } from '../utils/format'
import {
  AUDIENCE_META,
  CURATED_EXPLORE_PLACES,
  searchGeocodeNominatim,
  searchNearbyPlacesOverpass,
} from '../utils/explore'
import { loadGoogleMapsApiKey, searchGooglePlacesLive } from '../utils/googleMapsApi'
import {
  buildGoogleMapsDirectionsUrl,
  fetchRoadRoute,
  formatRouteDuration,
  TRAVEL_MODE_META,
} from '../utils/routing'
import { MapView } from './MapView'

interface ExploreViewProps {
  trip: Trip
  mapEngine: MapEngine
  travelMode: TravelMode
  onChangeMapEngine: (engine: MapEngine) => void
  onChangeTravelMode: (mode: TravelMode) => void
  onAddPlaceToTrip: (place: ExplorePlace, dayIndex: number) => void
  onNotify: (msg: string, type?: 'success' | 'info' | 'warning') => void
}

const MODE_OPTIONS: { id: TravelMode; label: string; icon: typeof Car }[] = [
  { id: 'driving', label: '自驾', icon: Car },
  { id: 'walking', label: '步行', icon: Footprints },
  { id: 'cycling', label: '骑行', icon: Bike },
  { id: 'transit', label: '公交', icon: TrainFront },
]

export function ExploreView({
  trip,
  mapEngine,
  travelMode,
  onChangeMapEngine,
  onChangeTravelMode,
  onAddPlaceToTrip,
  onNotify,
}: ExploreViewProps) {
  const [subTab, setSubTab] = useState<'discover' | 'route'>('discover')
  const [catFilter, setCatFilter] = useState<PlaceCategory | 'all'>('all')
  const [audience, setAudience] = useState<AudienceTag>('all')
  const [targetDay, setTargetDay] = useState(0)
  const [livePlaces, setLivePlaces] = useState<ExplorePlace[]>([])
  const [loadingLive, setLoadingLive] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [geocodeHits, setGeocodeHits] = useState<
    { title: string; subtitle: string; lat: number; lng: number }[]
  >([])
  const [searchingGeo, setSearchingGeo] = useState(false)

  // Route Finder state
  const [originId, setOriginId] = useState<string>(trip.stops[0]?.id || '')
  const [destStop, setDestStop] = useState<TravelStop | null>(trip.stops[1] || null)
  const [routeCompare, setRouteCompare] = useState<Partial<Record<TravelMode, RouteResult>>>({})
  const [activeRouteInfo, setActiveRouteInfo] = useState<RouteResult | null>(null)
  const [routeLoading, setRouteLoading] = useState(false)

  const center = useMemo(() => {
    if (!trip.stops.length) return { lat: 35.004, lng: 135.768 }
    const avgLat = trip.stops.reduce((s, x) => s + x.lat, 0) / trip.stops.length
    const avgLng = trip.stops.reduce((s, x) => s + x.lng, 0) / trip.stops.length
    return { lat: avgLat, lng: avgLng }
  }, [trip.stops])

  const allPlaces = useMemo(() => {
    const merged = [...livePlaces, ...CURATED_EXPLORE_PLACES]
    // Attach distance from current trip center & show nearby curated first
    return merged
      .map((p) => ({
        ...p,
        distanceKm:
          p.distanceKm ?? Math.round(haversineKm(center.lat, center.lng, p.lat, p.lng) * 10) / 10,
      }))
      .filter((p) => (catFilter === 'all' ? true : p.category === catFilter))
      .filter((p) => (audience === 'all' ? true : p.audiences.includes(audience)))
      .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999))
  }, [livePlaces, catFilter, audience, center])

  const originStop = trip.stops.find((s) => s.id === originId) || trip.stops[0] || null
  const previewStops = useMemo(() => {
    if (!originStop || !destStop) return []
    return [
      { ...originStop, dayIndex: 0, order: 0 },
      { ...destStop, dayIndex: 0, order: 1 },
    ]
  }, [originStop, destStop])

  // Compare all 4 travel modes live whenever origin/destination change in route finder
  useEffect(() => {
    if (subTab !== 'route' || previewStops.length < 2) return
    let cancelled = false
    setRouteCompare({})
    const modes: TravelMode[] = ['driving', 'walking', 'cycling', 'transit']
    modes.forEach(async (m) => {
      const res = await fetchRoadRoute(previewStops, m)
      if (!cancelled) {
        setRouteCompare((prev) => ({ ...prev, [m]: res }))
      }
    })
    return () => {
      cancelled = true
    }
  }, [subTab, previewStops])

  async function handleQueryNearby() {
    setLoadingLive(true)
    const gKey = loadGoogleMapsApiKey()
    if (gKey) {
      const qLabel =
        catFilter === 'food'
          ? '人气美食 咖啡厅 餐厅'
          : catFilter === 'nature'
            ? '自然公园 观景台 庭园'
            : catFilter === 'shop'
              ? '特色书店 市集 购物'
              : '热门好玩景点 推荐打卡'
      const gPlaces = await searchGooglePlacesLive(qLabel, center.lat, center.lng, gKey)
      if (gPlaces.length) {
        setLivePlaces(gPlaces)
        setLoadingLive(false)
        onNotify(`已通过 Google Maps API 实时检索到 ${gPlaces.length} 处推荐`, 'success')
        return
      }
    }
    const found = await searchNearbyPlacesOverpass(center.lat, center.lng, catFilter, 4500)
    setLoadingLive(false)
    if (found.length) {
      setLivePlaces(found)
      onNotify(`已从 OpenStreetMap 实时检索到 ${found.length} 处周边地点`, 'success')
    } else {
      onNotify('周边实时检索暂不可用，已为你展示精选推荐地点', 'warning')
    }
  }

  async function handleGeocodeSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!keyword.trim()) return
    setSearchingGeo(true)
    const gKey = loadGoogleMapsApiKey()
    if (gKey) {
      const gPlaces = await searchGooglePlacesLive(keyword, center.lat, center.lng, gKey)
      if (gPlaces.length) {
        setLivePlaces(gPlaces)
        setSearchingGeo(false)
        onNotify(`Google Maps API 找到 ${gPlaces.length} 处结果，已展示在下方列表`, 'success')
        return
      }
    }
    const hits = await searchGeocodeNominatim(keyword)
    setSearchingGeo(false)
    setGeocodeHits(hits)
    if (!hits.length) onNotify('未找到匹配地点，请换个关键词试试', 'info')
  }

  function handleFindRouteToPlace(place: ExplorePlace) {
    const newDest: TravelStop = {
      id: `dest-${place.id}`,
      dayIndex: 0,
      order: 1,
      title: place.title,
      category: place.category,
      status: 'planned',
      lat: place.lat,
      lng: place.lng,
      startTime: '12:00',
      durationMinutes: 60,
      notes: place.notes,
    }
    setDestStop(newDest)
    if (!originId && trip.stops[0]) setOriginId(trip.stops[0].id)
    setSubTab('route')
    onNotify(`已生成前往「${place.title}」的实时多交通路线`, 'success')
  }

  return (
    <div className="itinerary-layout view-enter">
      {/* Left panel: Explore or Route Finder */}
      <div className="itinerary-panel">
        <div className="import-tabs" style={{ marginBottom: 4 }}>
          <button
            className={`import-tab ${subTab === 'discover' ? 'active' : ''}`}
            onClick={() => setSubTab('discover')}
          >
            <Utensils size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
            找美食 & 全人群景点
          </button>
          <button
            className={`import-tab ${subTab === 'route' ? 'active' : ''}`}
            onClick={() => setSubTab('route')}
          >
            <Navigation size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
            实时找路线 & 对比
          </button>
        </div>

        {subTab === 'discover' ? (
          <>
            {/* Search bar + live Overpass */}
            <form
              onSubmit={handleGeocodeSearch}
              style={{ display: 'flex', gap: 8, marginTop: 4 }}
            >
              <div style={{ position: 'relative', flex: 1 }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: 11,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-muted)',
                  }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 34 }}
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="搜索城市、餐厅或景点（实时 Nominatim）"
                />
              </div>
              <button className="btn btn-ink btn-sm" type="submit" disabled={searchingGeo} style={{ height: 38 }}>
                {searchingGeo ? '搜索中…' : '搜索'}
              </button>
            </form>

            {geocodeHits.length > 0 && (
              <div
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-md)',
                  padding: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 4px', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                  <span>搜索结果 ({geocodeHits.length})</span>
                  <button onClick={() => setGeocodeHits([])} style={{ textDecoration: 'underline' }}>
                    收起
                  </button>
                </div>
                {geocodeHits.map((hit, idx) => (
                  <div className="preview-place-row" key={idx}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{hit.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{hit.subtitle}</div>
                    </div>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        onAddPlaceToTrip(
                          {
                            id: `geo-${Date.now()}-${idx}`,
                            title: hit.title,
                            subtitle: hit.subtitle,
                            category: 'sight',
                            lat: hit.lat,
                            lng: hit.lng,
                            audiences: ['solo', 'couple'],
                            source: 'osm_live',
                          },
                          targetDay,
                        )
                      }
                    >
                      <Plus size={13} /> 加入 Day {targetDay + 1}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Category filter chips */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {(
                [
                  ['all', '全部'],
                  ['food', '美食/咖啡'],
                  ['sight', '景点'],
                  ['nature', '自然公园'],
                  ['shop', '购物选物'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  className={`btn btn-sm ${catFilter === id ? 'btn-ink' : 'btn-secondary'}`}
                  onClick={() => setCatFilter(id)}
                >
                  {label}
                </button>
              ))}
              <button
                id="btn-query-nearby"
                className="btn btn-primary btn-sm"
                onClick={handleQueryNearby}
                disabled={loadingLive}
                style={{ marginLeft: 'auto' }}
              >
                <Compass size={13.5} />
                {loadingLive ? '检索中…' : '实时检索周边'}
              </button>
            </div>

            {/* Audience filter chips */}
            <div
              style={{
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', alignSelf: 'center', marginRight: 2 }}>
                适合人群：
              </span>
              {(Object.keys(AUDIENCE_META) as AudienceTag[]).map((tag) => (
                <button
                  key={tag}
                  className={`badge ${audience === tag ? 'cat-sight' : 'status-planned'}`}
                  style={{
                    cursor: 'pointer',
                    padding: '4px 10px',
                    fontSize: 11.5,
                    border: audience === tag ? '1px solid rgba(194,89,63,0.3)' : '1px solid transparent',
                  }}
                  onClick={() => setAudience(tag)}
                >
                  {AUDIENCE_META[tag].emoji} {AUDIENCE_META[tag].label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-muted)' }}>
              <span>共 {allPlaces.length} 处推荐 · 按距当前行程中心由近到远</span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                添加到
                <select
                  className="select"
                  style={{ width: 156, padding: '4px 8px', fontSize: 12 }}
                  value={targetDay}
                  onChange={(e) => setTargetDay(Number(e.target.value))}
                >
                  {Array.from({ length: trip.days }).map((_, d) => (
                    <option key={d} value={d}>
                      Day {d + 1} · {addDays(trip.startDate, d)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Discovered Place Cards */}
            <div className="stop-list" style={{ maxHeight: 540, overflowY: 'auto', paddingRight: 4 }}>
              {allPlaces.map((place) => (
                <article key={place.id} className="stop-card" style={{ cursor: 'default' }}>
                  <div className="stop-body">
                    <div className="stop-top">
                      <div>
                        <div className="stop-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{place.title}</span>
                          {place.source === 'osm_live' && (
                            <span className="badge status-done" style={{ fontSize: 10 }}>
                              实时
                            </span>
                          )}
                        </div>
                        {place.subtitle && (
                          <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                            {place.subtitle}
                          </div>
                        )}
                      </div>
                      <span className={`badge ${CATEGORY_META[place.category].bgClass}`}>
                        {CATEGORY_META[place.category].label}
                      </span>
                    </div>

                    <div className="stop-time-row">
                      {place.rating && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#B87D3B', fontWeight: 600 }}>
                          <Star size={12} fill="#B87D3B" /> {place.rating}
                        </span>
                      )}
                      {place.distanceKm !== undefined && (
                        <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <MapPin size={12} /> 距中心 {place.distanceKm > 100 ? `${Math.round(place.distanceKm)} km` : `${place.distanceKm} km`}
                        </span>
                      )}
                      {place.audiences.map((a) => (
                        <span key={a} className="badge status-planned" style={{ fontSize: 10.5 }}>
                          {AUDIENCE_META[a].label}
                        </span>
                      ))}
                    </div>

                    {place.notes && <p className="stop-notes">{place.notes}</p>}

                    <div className="stop-actions">
                      <div className="stop-actions-left" style={{ gap: 6 }}>
                        <button
                          className="btn btn-primary btn-sm"
                          style={{ height: 29 }}
                          onClick={() => onAddPlaceToTrip(place, targetDay)}
                        >
                          <Plus size={13} /> 加入 Day {targetDay + 1}
                        </button>
                        <button
                          className="btn btn-secondary btn-sm"
                          style={{ height: 29 }}
                          onClick={() => handleFindRouteToPlace(place)}
                        >
                          <Navigation size={13} /> 找路线
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : (
          /* Route Finder Panel */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--radius-lg)',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-default)',
                display: 'flex',
                flexDirection: 'column',
                gap: 9,
              }}
            >
              <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={15} style={{ color: 'var(--accent-terracotta)' }} />
                实时道路路线对比查询
              </div>
              <div className="field">
                <label className="field-label">出发地（行程站点）</label>
                <select
                  className="select"
                  value={originStop?.id || ''}
                  onChange={(e) => setOriginId(e.target.value)}
                >
                  {trip.stops.map((s) => (
                    <option key={s.id} value={s.id}>
                      Day {s.dayIndex + 1} · {s.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field-label">目的地</label>
                <select
                  className="select"
                  value={destStop?.id || ''}
                  onChange={(e) => {
                    const found = trip.stops.find((s) => s.id === e.target.value)
                    if (found) setDestStop(found)
                    else {
                      const curated = CURATED_EXPLORE_PLACES.find((c) => `dest-${c.id}` === e.target.value)
                      if (curated) {
                        setDestStop({
                          id: `dest-${curated.id}`,
                          dayIndex: 0,
                          order: 1,
                          title: curated.title,
                          category: curated.category,
                          status: 'planned',
                          lat: curated.lat,
                          lng: curated.lng,
                          startTime: '12:00',
                          durationMinutes: 60,
                        })
                      }
                    }
                  }}
                >
                  {destStop && !trip.stops.some((s) => s.id === destStop.id) && (
                    <option value={destStop.id}>探索地点 · {destStop.title}</option>
                  )}
                  {trip.stops.map((s) => (
                    <option key={s.id} value={s.id}>
                      Day {s.dayIndex + 1} · {s.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Mode comparison grid */}
            <div className="form-grid-2">
              {MODE_OPTIONS.map(({ id, label, icon: Icon }) => {
                const info = routeCompare[id]
                const meta = TRAVEL_MODE_META[id]
                const selected = travelMode === id
                return (
                  <button
                    key={id}
                    onClick={() => onChangeTravelMode(id)}
                    style={{
                      textAlign: 'left',
                      padding: 14,
                      borderRadius: 'var(--radius-md)',
                      background: selected ? 'var(--bg-surface-elevated)' : 'var(--bg-surface)',
                      border: selected
                        ? `2px solid ${meta.color}`
                        : '1px solid var(--border-subtle)',
                      boxShadow: selected ? 'var(--shadow-sm)' : 'var(--shadow-xs)',
                      transition: 'all 160ms ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, color: meta.color }}>
                        <Icon size={16} /> {label}
                      </span>
                      {selected && <span className="badge status-done" style={{ fontSize: 10 }}>当前</span>}
                    </div>
                    <div className="font-serif tabular-nums" style={{ fontSize: 20, fontWeight: 500 }}>
                      {info ? formatRouteDuration(info.durationMin) : '计算中…'}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }} className="tabular-nums">
                      {info ? `${info.distanceKm} km · ${info.isFallback ? '估算' : '实际道路'}` : meta.description}
                    </div>
                  </button>
                )
              })}
            </div>

            {previewStops.length === 2 && (
              <a
                href={buildGoogleMapsDirectionsUrl(previewStops, travelMode)}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary"
                style={{ width: '100%' }}
              >
                <ExternalLink size={14} /> 在 Google Maps 打开实时导航（{TRAVEL_MODE_META[travelMode].label}）
              </a>
            )}
          </div>
        )}
      </div>

      {/* Right: Interactive Dual-Engine Map */}
      <div className="map-sticky-card">
        <div className="map-overlay-bar">
          {/* Travel mode switcher */}
          <div className="map-seg-pill">
            {MODE_OPTIONS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={`map-seg-btn ${travelMode === id ? 'active' : ''}`}
                onClick={() => onChangeTravelMode(id)}
                title={label}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Map engine switcher: OSM vs Google */}
          <div className="map-seg-pill">
            <button
              className={`map-seg-btn ${mapEngine === 'osm' ? 'active' : ''}`}
              onClick={() => onChangeMapEngine('osm')}
            >
              OpenStreetMap
            </button>
            <button
              className={`map-seg-btn ${mapEngine === 'google' ? 'active' : ''}`}
              onClick={() => onChangeMapEngine('google')}
            >
              Google 地图
            </button>
          </div>
        </div>

        <MapView
          stops={subTab === 'route' && previewStops.length === 2 ? previewStops : trip.stops}
          activeDay={subTab === 'route' ? 0 : 'all'}
          selectedStopId={null}
          onSelectStop={() => {}}
          mapEngine={mapEngine}
          travelMode={travelMode}
          onRouteLoaded={(res, loading) => {
            setRouteLoading(loading)
            if (res) setActiveRouteInfo(res)
          }}
        />

        <div className="map-legend">
          <span
            style={{
              width: 18,
              height: 0,
              borderTop: `3px ${
                travelMode === 'walking'
                  ? 'dotted'
                  : travelMode === 'driving'
                    ? 'solid'
                    : 'dashed'
              } ${TRAVEL_MODE_META[travelMode].color}`,
              display: 'inline-block',
            }}
          />
          <span className="tabular-nums">
            {routeLoading
              ? '正在查询实际道路路线…'
              : activeRouteInfo
                ? `${TRAVEL_MODE_META[travelMode].label} · ${activeRouteInfo.distanceKm} km · ${formatRouteDuration(activeRouteInfo.durationMin)}`
                : `${TRAVEL_MODE_META[travelMode].label}路线`}
          </span>
        </div>
      </div>
    </div>
  )
}
