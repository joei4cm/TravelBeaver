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
  { id: 'transit', label: '公交', icon: TrainFront },
  { id: 'driving', label: '自驾', icon: Car },
  { id: 'walking', label: '步行', icon: Footprints },
  { id: 'cycling', label: '骑行', icon: Bike },
]

const QUICK_SEARCH_CHIPS: { label: string; query: string; cat: PlaceCategory | 'all' }[] = [
  { label: '人气餐馆', query: '人气餐馆 美食', cat: 'food' },
  { label: '咖啡茶室', query: '精品咖啡 茶室', cat: 'cafe' },
  { label: '必去景点', query: '热门景点 地标', cat: 'sight' },
  { label: '博物馆', query: '博物馆 美术馆', cat: 'museum' },
  { label: '自然公园', query: '公园 自然风光', cat: 'nature' },
  { label: '商场购物', query: '购物中心 特色书店', cat: 'shop' },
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
  const [targetDay, setTargetDay] = useState(-1) // default 想去清单
  const [places, setPlaces] = useState<ExplorePlace[]>([])
  const [loading, setLoading] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [searchRegion, setSearchRegion] = useState(trip.region || '')
  const [dataSourceLabel, setDataSourceLabel] = useState('')
  const [focusPoint, setFocusPoint] = useState<{
    lat: number
    lng: number
    label?: string
    zoom?: number
    bounds?: [[number, number], [number, number]]
  } | null>(null)

  // Keep default search region synced when user switches trips
  useEffect(() => {
    setSearchRegion(trip.region || '')
  }, [trip.id, trip.region])

  // Route Finder state
  const scheduledStops = useMemo(() => trip.stops.filter((s) => s.dayIndex >= 0), [trip.stops])
  const [originId, setOriginId] = useState<string>(scheduledStops[0]?.id || '')
  const [destStop, setDestStop] = useState<TravelStop | null>(scheduledStops[1] || null)
  const [routeCompare, setRouteCompare] = useState<Partial<Record<TravelMode, RouteResult>>>({})
  const [activeRouteInfo, setActiveRouteInfo] = useState<RouteResult | null>(null)
  const [routeLoading, setRouteLoading] = useState(false)

  const hasGoogleKey = Boolean(loadGoogleMapsApiKey())

  const tripCenter = useMemo(() => {
    if (!scheduledStops.length) return { lat: 35.004, lng: 135.768 }
    const avgLat = scheduledStops.reduce((s, x) => s + x.lat, 0) / scheduledStops.length
    const avgLng = scheduledStops.reduce((s, x) => s + x.lng, 0) / scheduledStops.length
    return { lat: avgLat, lng: avgLng }
  }, [scheduledStops])

  const originStop = scheduledStops.find((s) => s.id === originId) || scheduledStops[0] || null
  const previewStops = useMemo(() => {
    if (!originStop || !destStop) return []
    return [
      { ...originStop, dayIndex: 0, order: 0 },
      { ...destStop, dayIndex: 0, order: 1 },
    ]
  }, [originStop, destStop])

  useEffect(() => {
    if (subTab !== 'route' || previewStops.length < 2) return
    let cancelled = false
    setRouteCompare({})
    const modes: TravelMode[] = ['transit', 'driving', 'walking', 'cycling']
    modes.forEach(async (m) => {
      const res = await fetchRoadRoute(previewStops, m)
      if (!cancelled) setRouteCompare((prev) => ({ ...prev, [m]: res }))
    })
    return () => {
      cancelled = true
    }
  }, [subTab, previewStops])

  function focusOnPlaces(list: ExplorePlace[]) {
    if (!list.length) return
    if (list.length === 1) {
      setFocusPoint({ lat: list[0].lat, lng: list[0].lng, label: list[0].title, zoom: 13 })
      return
    }
    const lats = list.map((p) => p.lat)
    const lngs = list.map((p) => p.lng)
    const bounds: [[number, number], [number, number]] = [
      [Math.min(...lats), Math.min(...lngs)],
      [Math.max(...lats), Math.max(...lngs)],
    ]
    setFocusPoint({
      lat: (bounds[0][0] + bounds[1][0]) / 2,
      lng: (bounds[0][1] + bounds[1][1]) / 2,
      bounds,
    })
  }

  async function runLiveSearch(queryText: string, catHint: PlaceCategory | 'all' = 'all') {
    const q = queryText.trim()
    const region = searchRegion.trim()
    if (!q && !region) return

    setLoading(true)
    if (q) setKeyword(q)

    // 1. Resolve real region coordinates when a region is explicitly chosen (NOT hardcoded Kyoto!)
    let regionGeo: {
      lat: number
      lng: number
      bounds?: [[number, number], [number, number]]
    } | null = null

    if (region) {
      if (region === trip.region && scheduledStops.length > 0) {
        regionGeo = { lat: tripCenter.lat, lng: tripCenter.lng }
      } else {
        const geoHits = await searchGeocodeNominatim(region)
        if (geoHits.length > 0) {
          regionGeo = {
            lat: geoHits[0].lat,
            lng: geoHits[0].lng,
            bounds: geoHits[0].bounds,
          }
          setFocusPoint({
            lat: geoHits[0].lat,
            lng: geoHits[0].lng,
            label: geoHits[0].title,
            bounds: geoHits[0].bounds,
          })
        }
      }
    }

    // Build combined query: avoid double-prefixing if the keyword already contains the region
    const combinedQuery =
      region && q && !q.includes(region) ? `${region} ${q}` : q || region

    // 2. Live Google Places API (New) — NO Kyoto bias when region is empty!
    const gKey = loadGoogleMapsApiKey()
    if (gKey) {
      const gPlaces = await searchGooglePlacesLive(
        combinedQuery,
        regionGeo?.lat,
        regionGeo?.lng,
        gKey,
        regionGeo ? 35000 : 0,
      )
      if (gPlaces.length > 0) {
        setPlaces(gPlaces)
        setDataSourceLabel(`Google Places 实时 · ${gPlaces.length} 处`)
        focusOnPlaces(gPlaces)
        setLoading(false)
        return
      }
    }

    // 3. Fallback: live OpenStreetMap Overpass around the RESOLVED region center
    if (catHint !== 'all' && regionGeo) {
      const found = await searchNearbyPlacesOverpass(regionGeo.lat, regionGeo.lng, catHint, 8000)
      if (found.length > 0) {
        setPlaces(found)
        setDataSourceLabel(`OpenStreetMap 实时 · ${found.length} 处`)
        focusOnPlaces(found)
        setLoading(false)
        return
      }
    }

    // 4. Fallback: live Nominatim global search (never forces trip.region when empty!)
    const hits = await searchGeocodeNominatim(combinedQuery)
    setLoading(false)
    if (hits.length > 0) {
      const mapped: ExplorePlace[] = hits.map((h, i) => ({
        id: `geo-${Date.now()}-${i}`,
        title: h.title,
        subtitle: h.subtitle,
        category: catHint === 'all' ? 'sight' : catHint,
        lat: h.lat,
        lng: h.lng,
        address: h.subtitle,
        distanceKm: regionGeo
          ? Math.round(haversineKm(regionGeo.lat, regionGeo.lng, h.lat, h.lng) * 10) / 10
          : undefined,
        audiences: ['solo', 'couple'],
        notes: h.subtitle || '来自实时地图检索',
        source: 'osm_live',
      }))
      setPlaces(mapped)
      setDataSourceLabel(`OpenStreetMap 实时 · ${mapped.length} 处`)
      focusOnPlaces(mapped)
    } else {
      setPlaces([])
      setDataSourceLabel('')
      onNotify('未检索到匹配地点，试试清空地区直接搜关键词', 'info')
    }
  }

  function handleFindRouteToPlace(place: ExplorePlace) {
    setDestStop({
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
    })
    if (!originId && scheduledStops[0]) setOriginId(scheduledStops[0].id)
    setSubTab('route')
    onNotify(`已生成前往「${place.title}」的实时多交通路线`, 'success')
  }

  return (
    <div className="itinerary-layout view-enter">
      {/* Left panel: 100% Real-time search & recommendations (zero fake data) */}
      <div className="itinerary-panel">
        <div className="import-tabs" style={{ marginBottom: 4 }}>
          <button
            className={`import-tab ${subTab === 'discover' ? 'active' : ''}`}
            onClick={() => setSubTab('discover')}
          >
            <Utensils size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
            实时推荐检索
          </button>
          <button
            className={`import-tab ${subTab === 'route' ? 'active' : ''}`}
            onClick={() => setSubTab('route')}
          >
            <Navigation size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
            路线对比查询
          </button>
        </div>

        {subTab === 'discover' ? (
          <>
            {/* Explicit Region Picker: search in current trip region, any city/region (e.g. 北海道), or clear for global search */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                <MapPin
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: searchRegion.trim() ? 'var(--accent-terracotta)' : 'var(--ink-muted)',
                  }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 30, height: 34, fontSize: 12.5 }}
                  value={searchRegion}
                  onChange={(e) => setSearchRegion(e.target.value)}
                  placeholder="地区范围（留空则全球搜索，如：北海道）"
                  aria-label="搜索地区"
                />
              </div>
              {searchRegion.trim() ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ height: 34, padding: '0 8px', fontSize: 12, flexShrink: 0 }}
                  onClick={() => setSearchRegion('')}
                >
                  不限地区
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ height: 34, padding: '0 8px', fontSize: 12, flexShrink: 0 }}
                  onClick={() => setSearchRegion(trip.region || '')}
                >
                  回到{trip.region || '当前行程'}
                </button>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                runLiveSearch(keyword, 'all')
              }}
              style={{ display: 'flex', gap: 8 }}
            >
              <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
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
                  placeholder={
                    searchRegion.trim()
                      ? `在「${searchRegion.trim()}」搜索美食、景点、咖啡…`
                      : '直接搜任意地点或美食，如：北海道美食、札幌拉面…'
                  }
                />
              </div>
              <button className="btn btn-primary btn-sm" type="submit" disabled={loading} style={{ height: 38, flexShrink: 0 }}>
                {loading ? '搜索中…' : '搜索'}
              </button>
            </form>

            {/* Quick live category chips */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {QUICK_SEARCH_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  className="btn btn-secondary btn-sm"
                  disabled={loading}
                  onClick={() => runLiveSearch(chip.query, chip.cat)}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-muted)', gap: 8 }}>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {dataSourceLabel ||
                  (hasGoogleKey ? 'Google Places 实时搜索' : 'OpenStreetMap 实时搜索')}
              </span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                添加到
                <select
                  className="select"
                  style={{ width: 136, padding: '4px 8px', fontSize: 12 }}
                  value={targetDay}
                  onChange={(e) => setTargetDay(Number(e.target.value))}
                >
                  <option value={-1}>想去清单</option>
                  {Array.from({ length: trip.days }).map((_, d) => (
                    <option key={d} value={d}>
                      Day {d + 1} · {addDays(trip.startDate, d)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {places.length === 0 ? (
              <div className="empty-state" style={{ marginTop: 8 }}>
                <Compass size={26} style={{ color: 'var(--accent-terracotta)' }} />
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 17, fontWeight: 500 }}>
                  {searchRegion.trim()
                    ? `探索「${searchRegion.trim()}」好去处`
                    : '探索全球任意好去处'}
                </h3>
                <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', maxWidth: 320 }}>
                  切换上方地区即可搜不同城市；实时结果会同步标在地图上，点击即可加入想去清单。
                </p>
              </div>
            ) : (
              <div className="stop-list" style={{ maxHeight: 540, overflowY: 'auto', paddingRight: 4 }}>
                {places.map((place, idx) => (
                  <article
                    key={place.id}
                    className="stop-card"
                    onClick={() => setFocusPoint({ lat: place.lat, lng: place.lng, label: place.title, zoom: 15 })}
                  >
                    <div className="stop-body">
                      <div className="stop-top">
                        <div>
                          <div className="stop-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: 18,
                                height: 18,
                                borderRadius: '50%',
                                background: CATEGORY_META[place.category].color,
                                color: '#FFFDF9',
                                fontSize: 10,
                                fontWeight: 600,
                                flexShrink: 0,
                              }}
                            >
                              {idx + 1}
                            </span>
                            <span>{place.title}</span>
                          </div>
                          {place.address && (
                            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                              {place.address}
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
                            <MapPin size={12} /> 距搜索中心 {place.distanceKm} km
                          </span>
                        )}
                      </div>

                      {place.notes && <p className="stop-notes">{place.notes}</p>}

                      <div className="stop-actions" onClick={(e) => e.stopPropagation()}>
                        <div className="stop-actions-left" style={{ gap: 6 }}>
                          <button
                            className="btn btn-primary btn-sm"
                            style={{ height: 29 }}
                            onClick={() => onAddPlaceToTrip(place, targetDay)}
                          >
                            <Plus size={13} />{' '}
                            {targetDay < 0 ? '加入想去清单' : `加入 Day ${targetDay + 1}`}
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
            )}
          </>
        ) : (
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
                <label className="field-label">出发地</label>
                <select
                  className="select"
                  value={originStop?.id || ''}
                  onChange={(e) => setOriginId(e.target.value)}
                >
                  {trip.stops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.dayIndex < 0 ? '想去清单' : `Day ${s.dayIndex + 1}`} · {s.title}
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
                  }}
                >
                  {destStop && !trip.stops.some((s) => s.id === destStop.id) && (
                    <option value={destStop.id}>探索地点 · {destStop.title}</option>
                  )}
                  {trip.stops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.dayIndex < 0 ? '待排期' : `Day ${s.dayIndex + 1}`} · {s.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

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

      {/* Right: Same interactive dual-engine map */}
      <div className="map-sticky-card">
        <div className="map-overlay-bar">
          <div className="map-seg-pill">
            {MODE_OPTIONS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={`map-seg-btn ${travelMode === id ? 'active' : ''}`}
                onClick={() => onChangeTravelMode(id)}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="map-seg-pill">
            <button
              className={`map-seg-btn ${mapEngine === 'google' ? 'active' : ''}`}
              onClick={() => onChangeMapEngine('google')}
            >
              Google 地图
            </button>
            <button
              className={`map-seg-btn ${mapEngine === 'osm' ? 'active' : ''}`}
              onClick={() => onChangeMapEngine('osm')}
            >
              OpenStreetMap
            </button>
          </div>
        </div>

        <MapView
          stops={subTab === 'route' && previewStops.length === 2 ? previewStops : scheduledStops}
          previewPlaces={subTab === 'discover' ? places : []}
          activeDay={subTab === 'route' ? 0 : 'all'}
          selectedStopId={null}
          focusPoint={focusPoint}
          onSelectStop={() => {}}
          onPickCoordinate={(p) => onAddPlaceToTrip(p, targetDay)}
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
