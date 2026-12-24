import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  BedDouble,
  Bike,
  Bus,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Compass,
  CornerDownLeft,
  ExternalLink,
  Footprints,
  GripVertical,
  LocateFixed,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Star,
  TrainFront,
  X,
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
import {
  searchGeocodeNominatim,
  searchNearbyPlacesOverpass,
} from '../utils/explore'
import {
  addDays,
  CATEGORY_META,
  computeTripStats,
  formatDuration,
  formatShortDate,
  getDayColor,
  getWeekdayLabel,
  haversineKm,
  STATUS_META,
} from '../utils/format'
import {
  loadGoogleMapsApiKey,
  searchGooglePlacesLive,
  searchNearbyGooglePlaces,
} from '../utils/googleMapsApi'
import { getFlightAlertMeta, isFlightAbnormal } from '../utils/flightStatus'
import type { AppLang } from '../utils/i18n'
import {
  buildGoogleMapsDirectionsUrl,
  formatRouteDuration,
  TRAVEL_MODE_META,
} from '../utils/routing'
import {
  getDayStays,
  getDayTransits,
  getStayNights,
  getStayRange,
  getTransitMeta,
  getTransitSpan,
  isSightStop,
} from '../utils/stayTransit'
import { CityAutocomplete } from './CityAutocomplete'
import { type MapSearchJumpTarget } from './MapSearchBox'
import { MapView } from './MapView'

interface MapWorkspaceProps {
  lang?: AppLang
  panelMode: 'itinerary' | 'explore'
  trip: Trip
  activeDay: number | 'all' | 'draft'
  selectedStopId: string | null
  mapEngine: MapEngine
  travelMode: TravelMode
  onChangePanelMode: (mode: 'itinerary' | 'explore') => void
  onChangeMapEngine: (engine: MapEngine) => void
  onChangeTravelMode: (mode: TravelMode) => void
  onChangeDay: (day: number | 'all' | 'draft') => void
  onSelectStop: (stopId: string) => void
  onToggleDone: (stopId: string) => void
  onEditStop: (stop: TravelStop) => void
  onAddStop: (dayIndex: number) => void
  onQuickAddPlace: (place: ExplorePlace, dayIndex: number) => void
  onReorderStops: (dayIndex: number, fromId: string, toId: string) => void
  onMoveStopToDay: (stopId: string, newDayIndex: number) => void
  onOpenImport: () => void
  onNotify: (msg: string, type?: 'success' | 'info' | 'warning') => void
}

const MODE_OPTIONS: { id: TravelMode; label: string; icon: typeof Car }[] = [
  { id: 'rail', label: '轨道', icon: TrainFront },
  { id: 'bus', label: '公交', icon: Bus },
  { id: 'driving', label: '自驾', icon: Car },
  { id: 'walking', label: '步行', icon: Footprints },
  { id: 'cycling', label: '骑行', icon: Bike },
]

const QUICK_SEARCH_CHIPS: { label: string; query: string; cat: PlaceCategory | 'all' }[] = [
  { label: '餐厅', query: '餐厅', cat: 'food' },
  { label: '咖啡', query: '咖啡', cat: 'cafe' },
  { label: '景点', query: '景点', cat: 'sight' },
  { label: '博物馆', query: '博物馆', cat: 'museum' },
  { label: '公园', query: '公园', cat: 'nature' },
  { label: '商场', query: '商场', cat: 'shop' },
]

export function MapWorkspace({
  lang = 'zh-CN',
  panelMode,
  trip,
  activeDay,
  selectedStopId,
  mapEngine,
  travelMode,
  onChangePanelMode,
  onChangeMapEngine,
  onChangeTravelMode,
  onChangeDay,
  onSelectStop,
  onToggleDone,
  onEditStop,
  onAddStop,
  onQuickAddPlace,
  onReorderStops,
  onMoveStopToDay,
  onOpenImport,
  onNotify,
}: MapWorkspaceProps) {
  const stats = useMemo(() => computeTripStats(trip), [trip])

  // Panel open/collapse state (desktop left panel + mobile bottom sheet)
  const [panelCollapsed, setPanelCollapsed] = useState(false)
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(true)

  // Map state
  const [routeInfo, setRouteInfo] = useState<RouteResult | null>(null)
  const [routeLoading, setRouteLoading] = useState(false)
  const [focusPoint, setFocusPoint] = useState<MapSearchJumpTarget | null>(null)

  // Itinerary drag/filter state
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [dragOverDay, setDragOverDay] = useState<number | 'draft' | null>(null)
  const [catFilter, setCatFilter] = useState<PlaceCategory | 'all'>('all')

  // Explore live search state
  const [searchRegion, setSearchRegion] = useState(trip.region || '')
  const [keyword, setKeyword] = useState('')
  const [explorePlaces, setExplorePlaces] = useState<ExplorePlace[]>([])
  const [exploreLoading, setExploreLoading] = useState(false)
  const [dataSourceLabel, setDataSourceLabel] = useState('')
  const [expandedPlaceId, setExpandedPlaceId] = useState<string | null>(null)
  const [lastCatHint, setLastCatHint] = useState<PlaceCategory | 'all'>('all')
  const [exploreSort, setExploreSort] = useState<'smart' | 'popular' | 'rating' | 'distance' | 'default'>('smart')
  const [activeExploreId, setActiveExploreId] = useState<string | null>(null)
  const [cityMenuOpen, setCityMenuOpen] = useState(false)
  const [cityDraft, setCityDraft] = useState('')
  const [locating, setLocating] = useState(false)

  useEffect(() => {
    setSearchRegion(trip.region || '')
  }, [trip.id, trip.region])

  const scheduledStops = useMemo(() => trip.stops.filter((s) => s.dayIndex >= 0), [trip.stops])
  const poolStops = useMemo(() => trip.stops.filter((s) => s.dayIndex < 0), [trip.stops])
  const usedCategories = useMemo(
    () => Array.from(new Set(scheduledStops.map((s) => s.category))),
    [scheduledStops],
  )
  const currentDayForAdd = activeDay === 'all' || activeDay === 'draft' ? 0 : activeDay
  const isExploreOpen = panelMode === 'explore'
  const quickAddDay = typeof activeDay === 'number' ? activeDay : -1
  const displayedDays: number[] =
    activeDay === 'all' || activeDay === 'draft'
      ? Array.from({ length: trip.days }, (_, i) => i)
      : [activeDay]

  useEffect(() => {
    if (!activeExploreId || !isExploreOpen) return
    const el = document.querySelector(`[data-explore-id="${activeExploreId}"]`)
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [activeExploreId, isExploreOpen])

  const modeMeta = TRAVEL_MODE_META[travelMode]
  const ModeIcon = MODE_OPTIONS.find((m) => m.id === travelMode)?.icon || TrainFront
  const hasGoogleKey = Boolean(loadGoogleMapsApiKey())

  const tripCenter = useMemo(() => {
    if (!scheduledStops.length) return { lat: 35.004, lng: 135.768 }
    return {
      lat: scheduledStops.reduce((s, x) => s + x.lat, 0) / scheduledStops.length,
      lng: scheduledStops.reduce((s, x) => s + x.lng, 0) / scheduledStops.length,
    }
  }, [scheduledStops])

  const sortedExplorePlaces = useMemo(() => {
    if (explorePlaces.length <= 1 || exploreSort === 'default') return explorePlaces
    const list = [...explorePlaces]
    const smartScore = (p: ExplorePlace) => {
      const rating = p.rating ?? 3.8
      const pop = Math.log10((p.userRatingCount ?? 0) + 1) // 0 ~ 5
      const openBonus = p.openNow === true ? 0.35 : p.openNow === false ? -0.25 : 0
      const distPenalty =
        typeof p.distanceKm === 'number' ? Math.min(p.distanceKm / 12, 1.5) * 0.4 : 0
      return rating * 1.15 + pop * 0.8 + openBonus - distPenalty
    }
    list.sort((a, b) => {
      if (exploreSort === 'smart') return smartScore(b) - smartScore(a)
      if (exploreSort === 'popular') {
        const diff = (b.userRatingCount ?? -1) - (a.userRatingCount ?? -1)
        return diff !== 0 ? diff : (b.rating ?? 0) - (a.rating ?? 0)
      }
      if (exploreSort === 'rating') {
        const diff = (b.rating ?? -1) - (a.rating ?? -1)
        return diff !== 0 ? diff : (b.userRatingCount ?? 0) - (a.userRatingCount ?? 0)
      }
      if (exploreSort === 'distance') {
        const da = typeof a.distanceKm === 'number' ? a.distanceKm : Number.POSITIVE_INFINITY
        const db = typeof b.distanceKm === 'number' ? b.distanceKm : Number.POSITIVE_INFINITY
        return da - db
      }
      return 0
    })
    return list
  }, [explorePlaces, exploreSort])

  function focusOnPlaces(list: ExplorePlace[]) {
    if (!list.length) return
    if (list.length === 1) {
      setFocusPoint({ lat: list[0].lat, lng: list[0].lng, label: list[0].title, zoom: 14 })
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

  async function runLiveSearch(
    queryText: string,
    catHint: PlaceCategory | 'all' = 'all',
    regionOverride?: string,
    regionGeoOverride?: { lat: number; lng: number; bounds?: [[number, number], [number, number]] } | null,
  ) {
    const q = queryText.trim()
    const region = (regionOverride !== undefined ? regionOverride : searchRegion).trim()
    if (!q && !region) return

    setExploreLoading(true)
    setLastCatHint(catHint)
    if (q) setKeyword(q)

    let regionGeo: { lat: number; lng: number; bounds?: [[number, number], [number, number]] } | null =
      regionGeoOverride ?? null
    if (!regionGeo && region) {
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

    const combinedQuery =
      region && q && !q.includes(region) ? `${region} ${q}` : q || region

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
        setExplorePlaces(gPlaces)
        setDataSourceLabel(`Google Places 实时 · ${gPlaces.length} 处`)
        focusOnPlaces(gPlaces)
        setExploreLoading(false)
        return
      }
    }

    if (catHint !== 'all' && regionGeo) {
      const found = await searchNearbyPlacesOverpass(regionGeo.lat, regionGeo.lng, catHint, 8000)
      if (found.length > 0) {
        setExplorePlaces(found)
        setDataSourceLabel(`OpenStreetMap 实时 · ${found.length} 处`)
        focusOnPlaces(found)
        setExploreLoading(false)
        return
      }
    }

    const hits = await searchGeocodeNominatim(combinedQuery)
    setExploreLoading(false)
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
      setExplorePlaces(mapped)
      setDataSourceLabel(`OpenStreetMap 实时 · ${mapped.length} 处`)
      focusOnPlaces(mapped)
    } else {
      setExplorePlaces([])
      setDataSourceLabel('')
      onNotify('未检索到匹配地点，试试清空地区直接搜关键词', 'info')
    }
  }

  async function handleExploreAtCoordinate(lat: number, lng: number) {
    setPanelCollapsed(false)
    setMobileSheetExpanded(true)
    onChangePanelMode('explore')
    setExploreLoading(true)
    setExpandedPlaceId(null)
    setFocusPoint({ lat, lng, zoom: 14 })

    // Reverse-geocode silently to display a readable area name in the region field
    let areaLabel = `${lat.toFixed(3)}, ${lng.toFixed(3)}`
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=zh-CN`,
      )
      if (r.ok) {
        const d = await r.json()
        const addr = d?.address || {}
        const picked =
          addr.suburb ||
          addr.neighbourhood ||
          addr.city_district ||
          addr.city ||
          addr.town ||
          addr.village ||
          d?.name
        if (picked) areaLabel = String(picked)
      }
    } catch {
      // ignore reverse-geocode failure
    }
    setSearchRegion(areaLabel)

    const gKey = loadGoogleMapsApiKey()
    const trimmedKeyword = keyword.trim()

    if (trimmedKeyword && gKey) {
      const gPlaces = await searchGooglePlacesLive(trimmedKeyword, lat, lng, gKey, 3500)
      if (gPlaces.length > 0) {
        setExplorePlaces(gPlaces)
        setDataSourceLabel(`Google Places 周边 · ${gPlaces.length} 处`)
        setExploreLoading(false)
        focusOnPlaces(gPlaces)
        return
      }
    }

    if (gKey) {
      const nearby = await searchNearbyGooglePlaces(lat, lng, 1500, gKey)
      if (nearby.length > 0) {
        setExplorePlaces(nearby)
        setDataSourceLabel(`Google Places 周边 · ${nearby.length} 处`)
        setExploreLoading(false)
        focusOnPlaces(nearby)
        return
      }
    }

    const fallbackCat: PlaceCategory = lastCatHint === 'all' ? 'sight' : lastCatHint
    const osmHits = await searchNearbyPlacesOverpass(lat, lng, fallbackCat, 2500)
    setExploreLoading(false)
    if (osmHits.length > 0) {
      setExplorePlaces(osmHits)
      setDataSourceLabel(`OpenStreetMap 周边 · ${osmHits.length} 处`)
      focusOnPlaces(osmHits)
    } else {
      setExplorePlaces([])
      setDataSourceLabel('')
      onNotify(`「${areaLabel}」附近暂未找到候选地点，试试输入关键词搜索`, 'info')
    }
  }

  function handleLocateCurrentCity() {
    if (!navigator.geolocation) {
      onNotify('当前浏览器不支持定位功能', 'warning')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords
        let label = '当前位置'
        try {
          const r = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=zh-CN`,
          )
          if (r.ok) {
            const d = await r.json()
            const addr = d?.address || {}
            label = String(
              addr.city || addr.town || addr.suburb || addr.county || addr.state || '当前位置',
            )
          }
        } catch {
          // keep fallback label
        }
        setLocating(false)
        setCityMenuOpen(false)
        setSearchRegion(label)
        setFocusPoint({ lat, lng, label, zoom: 13 })
        onNotify(`已定位至「${label}」`, 'success')
      },
      (err) => {
        setLocating(false)
        onNotify(
          err.code === 1
            ? '未获得定位权限，请在浏览器设置中允许定位'
            : '定位失败，请手动输入城市名称',
          'warning',
        )
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    )
  }

  const renderExploreBody = () => (
    <div className="mw-explore-content">
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <CityAutocomplete
          id="mw-explore-region"
          value={searchRegion}
          onChange={setSearchRegion}
          onSelect={(m) => {
            setSearchRegion(m.title)
            setFocusPoint({
              lat: m.lat,
              lng: m.lng,
              label: m.title,
              bounds: m.bounds,
            })
            void runLiveSearch(keyword, lastCatHint, m.title, {
              lat: m.lat,
              lng: m.lng,
              bounds: m.bounds,
            })
          }}
          placeholder="地区范围（留空则全球搜）"
          ariaLabel="搜索地区"
          inputStyle={{ height: 34, fontSize: 12.5 }}
        />
        {searchRegion.trim() ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ height: 34, padding: '0 8px', fontSize: 11.5, flexShrink: 0 }}
            onClick={() => {
              setSearchRegion('')
              if (keyword.trim()) {
                void runLiveSearch(keyword, lastCatHint, '', null)
              }
            }}
          >
            不限
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ height: 34, padding: '0 8px', fontSize: 11.5, flexShrink: 0 }}
            onClick={() => {
              const nextRegion = trip.region || ''
              setSearchRegion(nextRegion)
              if (nextRegion && (keyword.trim() || explorePlaces.length > 0)) {
                void runLiveSearch(keyword, lastCatHint, nextRegion, null)
              }
            }}
          >
            当前
          </button>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          runLiveSearch(keyword, 'all')
        }}
        style={{ display: 'flex', gap: 6 }}
      >
        <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--ink-muted)',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 32, height: 36, fontSize: 12.5 }}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={
              searchRegion.trim()
                ? `在「${searchRegion.trim()}」搜美食、景点…`
                : '搜任意地点或美食，如北海道拉面…'
            }
          />
        </div>
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={exploreLoading}
          style={{ height: 36, flexShrink: 0 }}
        >
          {exploreLoading ? '搜索中' : '搜索'}
        </button>
      </form>

      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
        {QUICK_SEARCH_CHIPS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={exploreLoading}
            style={{ height: 27, padding: '0 9px', fontSize: 11.5 }}
            onClick={() => runLiveSearch(chip.query, chip.cat)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="mw-explore-meta-row">
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {dataSourceLabel || (hasGoogleKey ? 'Google Places 实时' : 'OpenStreetMap 实时')}
          {explorePlaces.length > 0 ? ' · 拖至左侧日程' : ''}
        </span>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ height: 24, padding: '0 6px', fontSize: 11.5, color: 'var(--accent-terracotta)', flexShrink: 0 }}
          onClick={() => onAddStop(quickAddDay)}
        >
          手动录入
        </button>
      </div>

      {explorePlaces.length > 1 && (
        <div className="mw-sort-bar" role="group" aria-label="排序方式">
          {(
            [
              { id: 'smart', label: '智能排序' },
              { id: 'popular', label: '受欢迎度' },
              { id: 'rating', label: '评分最高' },
              { id: 'distance', label: '距离最近' },
              { id: 'default', label: '默认' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`mw-sort-chip ${exploreSort === opt.id ? 'active' : ''}`}
              onClick={() => setExploreSort(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {explorePlaces.length === 0 ? (
        <div className="empty-state" style={{ padding: '24px 12px' }}>
          <Compass size={24} style={{ color: 'var(--accent-terracotta)' }} />
          <div style={{ fontSize: 13.5, fontWeight: 500 }}>
            {searchRegion.trim() ? `探索「${searchRegion.trim()}」` : '探索全球好去处'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            结果会同步标在地图上，直接把候选卡片拖到左侧某天或想去清单即可。
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={exploreLoading}
            style={{ marginTop: 8, height: 30, fontSize: 12 }}
            onClick={() => {
              const targetLat = focusPoint?.lat ?? tripCenter.lat
              const targetLng = focusPoint?.lng ?? tripCenter.lng
              void handleExploreAtCoordinate(targetLat, targetLng)
            }}
          >
            <Compass size={13} /> 探索当前区域热门
          </button>
        </div>
      ) : (
        <div className="mw-stop-list">
          {sortedExplorePlaces.map((place, idx) => {
            const isExpanded = expandedPlaceId === place.id
            const isActive = activeExploreId === place.id
            const reviewCount = place.reviews?.length || 0
            const hasDetails = Boolean(place.editorialSummary || reviewCount > 0 || place.googleMapsUri)
            return (
              <article
                key={place.id}
                data-explore-id={place.id}
                className={`mw-stop-card mw-explore-card ${isActive ? 'active' : ''}`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-tb-place', JSON.stringify(place))
                  e.dataTransfer.effectAllowed = 'copy'
                }}
                onClick={() => {
                  setActiveExploreId(place.id)
                  setFocusPoint({ lat: place.lat, lng: place.lng, label: place.title, zoom: 15 })
                }}
                title="拖到左侧某天或想去清单添加，点击定位并高亮地图标号"
              >
                <GripVertical size={13} className="mw-explore-grip" />
                <div className="mw-explore-badge" aria-hidden="true">
                  E{idx + 1}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                    <div className="mw-stop-title">{place.title}</div>
                    <span className={`badge ${CATEGORY_META[place.category].bgClass}`} style={{ fontSize: 10, padding: '1px 6px', flexShrink: 0 }}>
                      {CATEGORY_META[place.category].label}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                    {place.rating && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#B87D3B', fontWeight: 600 }}>
                        <Star size={11} fill="#B87D3B" /> {place.rating}
                        {typeof place.userRatingCount === 'number' && (
                          <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>
                            ({place.userRatingCount.toLocaleString()})
                          </span>
                        )}
                      </span>
                    )}
                    {typeof place.openNow === 'boolean' && (
                      <span
                        className={`mw-open-pill ${place.openNow ? 'open' : 'closed'}`}
                      >
                        {place.openNow ? '营业中' : '已打烊'}
                      </span>
                    )}
                    {place.priceLevel && <span>{place.priceLevel}</span>}
                    {place.distanceKm !== undefined && (
                      <span className="tabular-nums">{place.distanceKm} km</span>
                    )}
                  </div>
                  {place.editorialSummary && (
                    <div className={`mw-explore-summary ${isExpanded ? 'expanded' : ''}`}>
                      {place.editorialSummary}
                    </div>
                  )}
                  {place.address && (
                    <div className="mw-stop-notes">{place.address}</div>
                  )}
                  {hasDetails && (
                    <div className="mw-explore-detail-bar" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="mw-explore-reviews-toggle"
                        onClick={() => setExpandedPlaceId(isExpanded ? null : place.id)}
                      >
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        <span>
                          {reviewCount > 0 ? `评价 (${reviewCount})` : '查看详情'}
                        </span>
                      </button>
                      {place.googleMapsUri && (
                        <a
                          href={place.googleMapsUri}
                          target="_blank"
                          rel="noreferrer"
                          className="mw-explore-map-link"
                        >
                          Google Maps <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                  )}
                  {isExpanded && (
                    <div className="mw-explore-reviews-box" onClick={(e) => e.stopPropagation()}>
                      {reviewCount > 0 ? (
                        place.reviews!.map((rv, rIdx) => (
                          <div key={rIdx} className="mw-review-item">
                            <div className="mw-review-head">
                              <span className="mw-review-author">{rv.author}</span>
                              <span className="mw-review-meta">
                                {typeof rv.rating === 'number' && (
                                  <span style={{ color: '#B87D3B', fontWeight: 600 }}>
                                    ★ {rv.rating}
                                  </span>
                                )}
                                {rv.relativeTime && <span>{rv.relativeTime}</span>}
                              </span>
                            </div>
                            <p className="mw-review-text">{rv.text}</p>
                          </div>
                        ))
                      ) : (
                        <div className="mw-review-empty">
                          暂无公开文字评价，可点击上方 Google Maps 查看更多。
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-btn mw-explore-quick-add"
                  onClick={(e) => {
                    e.stopPropagation()
                    onQuickAddPlace(place, quickAddDay)
                  }}
                  title={quickAddDay < 0 ? '加入想去清单' : `快速加入 D${quickAddDay + 1}`}
                  aria-label={quickAddDay < 0 ? '加入想去清单' : `快速加入 D${quickAddDay + 1}`}
                >
                  <Plus size={14} />
                </button>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )

  return (
    <div className="map-workspace view-enter">
      {/* Full-viewport persistent interactive background map */}
      <div className="map-workspace-canvas">
        <MapView
          stops={scheduledStops}
          previewPlaces={panelMode === 'explore' ? sortedExplorePlaces : []}
          activeDay={activeDay === 'draft' ? 'all' : activeDay}
          selectedStopId={selectedStopId}
          focusPoint={focusPoint}
          onSelectStop={(id) => {
            onSelectStop(id)
            setPanelCollapsed(false)
            setMobileSheetExpanded(true)
          }}
          onClearSelectedStop={() => onSelectStop('')}
          onToggleStopDone={onToggleDone}
          onEditStop={onEditStop}
          onPickCoordinate={(place) => onQuickAddPlace(place, -1)}
          selectedExploreId={activeExploreId}
          onSelectExplorePlace={(id) => {
            setActiveExploreId(id)
            setPanelCollapsed(false)
          }}
          onExploreAt={(lat, lng) => {
            void handleExploreAtCoordinate(lat, lng)
          }}
          mapEngine={mapEngine}
          travelMode={travelMode}
          onChangeTravelMode={onChangeTravelMode}
          onRouteLoaded={(res, loading) => {
            setRouteLoading(loading)
            if (res) setRouteInfo(res)
          }}
        />
      </div>

      {/* Top-right floating map controls (clean engine toggle only; transport mode lives inside route popover) */}
      <div className="mw-top-controls">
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
            OSM
          </button>
        </div>
      </div>

      {/* Compact City Switcher pill + popover with GPS auto-locate */}
      <div
        className={`mw-city-wrap ${panelCollapsed ? 'panel-closed' : ''} ${
          isExploreOpen && !panelCollapsed ? 'explore-open' : ''
        }`}
      >
        <button
          type="button"
          className={`mw-city-pill ${cityMenuOpen ? 'active' : ''}`}
          onClick={() => setCityMenuOpen((v) => !v)}
          title="切换城市或自动定位"
        >
          <MapPin size={14} style={{ color: 'var(--accent-primary, var(--accent-terracotta))', flexShrink: 0 }} />
          <span className="mw-city-pill-label">
            {searchRegion.trim() || trip.region || '切换城市'}
          </span>
          <ChevronDown size={13} style={{ opacity: 0.7, flexShrink: 0 }} />
        </button>

        {cityMenuOpen && (
          <div className="mw-city-popover" role="dialog" aria-label="切换城市">
            <div className="mw-city-popover-head">
              <span>切换地图城市</span>
              <button
                type="button"
                className="map-context-close"
                onClick={() => setCityMenuOpen(false)}
                aria-label="关闭"
              >
                <X size={13} />
              </button>
            </div>
            <CityAutocomplete
              id="mw-city-switcher-input"
              value={cityDraft}
              onChange={setCityDraft}
              onSelect={(m) => {
                setCityDraft('')
                setCityMenuOpen(false)
                setSearchRegion(m.title)
                setFocusPoint({
                  lat: m.lat,
                  lng: m.lng,
                  label: m.title,
                  bounds: m.bounds,
                })
                if (isExploreOpen) {
                  void runLiveSearch(keyword, lastCatHint, m.title, {
                    lat: m.lat,
                    lng: m.lng,
                    bounds: m.bounds,
                  })
                }
              }}
              placeholder="输入城市名称，如：东京、大阪、札幌…"
              ariaLabel="切换城市"
              inputStyle={{ height: 34, fontSize: 12.5 }}
            />
            <div className="mw-city-popover-actions">
              <button
                type="button"
                className="mw-city-action-btn"
                disabled={locating}
                onClick={handleLocateCurrentCity}
              >
                <LocateFixed size={13.5} style={{ color: '#0284c7' }} />
                <span>{locating ? '正在获取位置…' : '自动获取当前位置'}</span>
              </button>
              <button
                type="button"
                className="mw-city-action-btn"
                onClick={() => {
                  setCityMenuOpen(false)
                  setSearchRegion(trip.region || '')
                  setFocusPoint({
                    lat: tripCenter.lat,
                    lng: tripCenter.lng,
                    label: trip.region || trip.title,
                    zoom: 12,
                  })
                }}
              >
                <Compass size={13.5} style={{ color: 'var(--accent-terracotta)' }} />
                <span>回到行程中心（{trip.region || trip.title}）</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Expand pill shown on desktop when left floating panel is collapsed */}
      {panelCollapsed && (
        <button
          type="button"
          className="mw-expand-pill"
          onClick={() => setPanelCollapsed(false)}
        >
          <PanelLeftOpen size={15} />
          <span>展开日程</span>
        </button>
      )}

      {/* Bottom floating route legend pill */}
      <div
        className={`mw-route-pill ${panelCollapsed ? 'panel-closed' : ''} ${
          isExploreOpen && !panelCollapsed ? 'explore-open' : ''
        }`}
      >
        <span
          style={{
            width: 16,
            height: 0,
            borderTop: `3px ${
              travelMode === 'walking'
                ? 'dotted'
                : travelMode === 'driving'
                  ? 'solid'
                  : 'dashed'
            } ${modeMeta.color}`,
            display: 'inline-block',
          }}
        />
        <span className="tabular-nums">
          {routeLoading
            ? '正在查询道路路线…'
            : routeInfo
              ? `${modeMeta.label} · ${routeInfo.distanceKm} km · ${formatRouteDuration(routeInfo.durationMin)}`
              : `${modeMeta.label}路线`}
        </span>
        {routeInfo && scheduledStops.length >= 2 && (
          <a
            href={buildGoogleMapsDirectionsUrl(
              activeDay === 'all' || activeDay === 'draft'
                ? scheduledStops
                : scheduledStops.filter((s) => s.dayIndex === activeDay),
              travelMode,
            )}
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              color: 'var(--accent-terracotta)',
              fontWeight: 600,
            }}
          >
            导航 <ExternalLink size={11} />
          </a>
        )}
        {isExploreOpen && explorePlaces.length > 0 && (
          <span className="tb-explore-legend">
            <span className="tb-legend-dot solid" /> 日程
            <span className="tb-legend-dot dashed">E</span> 候选
          </span>
        )}
      </div>

      {/* Floating Glass Dock (Left Itinerary + Side-by-side Explore Drawer on Desktop) */}
      <div className="mw-dock">
        <aside
          className={`mw-panel ${panelCollapsed ? 'collapsed' : ''} ${
            mobileSheetExpanded ? 'sheet-open' : 'sheet-peek'
          } ${isExploreOpen ? 'mobile-explore-active' : ''}`}
          aria-label="日程规划浮窗"
        >
          {/* Mobile grab handle */}
          <button
            type="button"
            className="mw-sheet-handle"
            onClick={() => setMobileSheetExpanded((v) => !v)}
            aria-label={mobileSheetExpanded ? '收起面板' : '展开面板'}
          >
            <span className="mw-handle-bar" />
          </button>

          {/* Compact trip header inside floating card */}
          <div className="mw-panel-header">
            <img src={trip.coverImage} alt={trip.title} className="mw-trip-thumb" />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="mw-trip-title">{trip.title}</div>
              <div className="mw-trip-meta tabular-nums">
                {trip.startDate.slice(5)}–{addDays(trip.startDate, trip.days - 1).slice(5)} · {stats.totalStops} 处 · {stats.totalKm} km
              </div>
            </div>
            <button
              type="button"
              className="icon-btn mw-desktop-collapse"
              onClick={() => setPanelCollapsed(true)}
              title="收起面板查看完整地图"
              aria-label="收起面板"
            >
              <PanelLeftClose size={16} />
            </button>
            <button
              type="button"
              className="icon-btn mw-mobile-toggle"
              onClick={() => setMobileSheetExpanded((v) => !v)}
              aria-label={mobileSheetExpanded ? '收起' : '展开'}
            >
              {mobileSheetExpanded ? <ChevronDown size={17} /> : <ChevronUp size={17} />}
            </button>
          </div>

          {/* Scrollable body: Itinerary always visible on desktop */}
          <div className="mw-panel-body">
            <div className="mw-itinerary-pane">
              {(() => {
                const abnormalFlights = scheduledStops.filter((s) =>
                  isFlightAbnormal(s.flight),
                )
                if (abnormalFlights.length === 0) return null
                const first = abnormalFlights[0]
                const meta = getFlightAlertMeta(first.flight)
                const hasDanger = abnormalFlights.some(
                  (s) => getFlightAlertMeta(s.flight).severity === 'danger',
                )
                return (
                  <button
                    type="button"
                    className={`flight-alert-banner ${hasDanger ? 'danger' : ''}`}
                    onClick={() => {
                      if (typeof first.dayIndex === 'number') {
                        onChangeDay(first.dayIndex)
                      }
                      onSelectStop(first.id)
                      onEditStop(first)
                    }}
                    title="点击查看并更新航班动态"
                  >
                    <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                    <span style={{ flex: 1, textAlign: 'left' }}>
                      {first.flight?.flightNumber || first.title}：{meta.label}
                      {abnormalFlights.length > 1
                        ? `（共 ${abnormalFlights.length} 班异常）`
                        : ''}
                    </span>
                    <span style={{ fontSize: 11, opacity: 0.85, flexShrink: 0 }}>
                      查看 →
                    </span>
                  </button>
                )
              })()}
              {/* Wrapped Day Grid — sticky while scrolling; compact horizontal strip for trips > 6 days */}
              <div
                className={`mw-day-grid ${trip.days > 6 ? 'mw-day-grid-scroll' : ''}`}
                role="tablist"
                aria-label="选择日程"
              >
                <button
                  type="button"
                  className={`mw-day-pill ${activeDay === 'all' ? 'active' : ''}`}
                  onClick={() => onChangeDay('all')}
                >
                  <span className="mw-day-label">全部</span>
                  <span className="mw-day-sub tabular-nums">{scheduledStops.length}</span>
                </button>
                {Array.from({ length: trip.days }).map((_, d) => {
                  const count = scheduledStops.filter((s) => s.dayIndex === d).length
                  const dateStr = addDays(trip.startDate, d)
                  return (
                    <button
                      key={d}
                      type="button"
                      className={`mw-day-pill ${activeDay === d ? 'active' : ''} ${
                        dragOverDay === d ? 'drop-over' : ''
                      }`}
                      onClick={() => onChangeDay(d)}
                      onDragOver={(e) => {
                        e.preventDefault()
                        setDragOverDay(d)
                      }}
                      onDragLeave={() => setDragOverDay(null)}
                      onDrop={(e) => {
                        e.preventDefault()
                        const rawPlace = e.dataTransfer.getData('application/x-tb-place')
                        if (rawPlace) {
                          try {
                            onQuickAddPlace(JSON.parse(rawPlace) as ExplorePlace, d)
                          } catch {
                            // ignore invalid payload
                          }
                        } else if (draggingId) {
                          onMoveStopToDay(draggingId, d)
                        }
                        setDraggingId(null)
                        setDragOverDay(null)
                      }}
                      title={`${formatShortDate(dateStr)} ${getWeekdayLabel(dateStr)} · ${count} 处`}
                    >
                      <span className="mw-day-label">
                        <span className="day-color-dot" style={{ background: getDayColor(d) }} />
                        D{d + 1}
                      </span>
                      <span className="mw-day-sub tabular-nums">{formatShortDate(dateStr)}</span>
                    </button>
                  )
                })}
              </div>

              {/* Want-to-go Pool Tray */}
              <div
                className={`pool-tray ${dragOverDay === 'draft' ? 'drop-over' : ''}`}
                style={{ marginBottom: 8, padding: '8px 10px' }}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOverDay('draft')
                }}
                onDragLeave={() => setDragOverDay(null)}
                onDrop={(e) => {
                  e.preventDefault()
                  const rawPlace = e.dataTransfer.getData('application/x-tb-place')
                  if (rawPlace) {
                    try {
                      onQuickAddPlace(JSON.parse(rawPlace) as ExplorePlace, -1)
                    } catch {
                      // ignore invalid payload
                    }
                  } else if (draggingId) {
                    onMoveStopToDay(draggingId, -1)
                  }
                  setDraggingId(null)
                  setDragOverDay(null)
                }}
              >
                <div className="pool-tray-head">
                  <span className="pool-tray-title" style={{ fontSize: 12 }}>
                    想去清单 <span className="tabular-nums">({poolStops.length})</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ height: 24, padding: '0 7px', fontSize: 11.5 }}
                    onClick={() => {
                      onChangePanelMode('explore')
                    }}
                  >
                    <Plus size={12} /> 收集
                  </button>
                </div>
                {poolStops.length === 0 ? (
                  <div className="pool-tray-empty" style={{ fontSize: 11.5 }}>
                    点击地图或搜索「+」收集地点，再拖进上方日期
                  </div>
                ) : (
                  <div className="pool-chips">
                    {poolStops.map((p) => (
                      <div
                        key={p.id}
                        className="pool-chip"
                        draggable
                        onDragStart={() => setDraggingId(p.id)}
                        onDragEnd={() => {
                          setDraggingId(null)
                          setDragOverDay(null)
                        }}
                        onClick={() => onEditStop(p)}
                      >
                        <span
                          className="day-color-dot"
                          style={{ background: CATEGORY_META[p.category].color }}
                        />
                        <span className="pool-chip-title">{p.title}</span>
                        <button
                          type="button"
                          className="pool-chip-add"
                          onClick={(e) => {
                            e.stopPropagation()
                            onMoveStopToDay(p.id, currentDayForAdd)
                          }}
                        >
                          +D{currentDayForAdd + 1}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Compact category filter + add button (enters Explore directly) */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 8 }}>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
                  <button
                    type="button"
                    className={`badge ${catFilter === 'all' ? 'status-done' : 'status-draft'}`}
                    style={{ cursor: 'pointer', padding: '2px 7px', fontSize: 10.5 }}
                    onClick={() => setCatFilter('all')}
                  >
                    全部
                  </button>
                  {usedCategories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`badge ${catFilter === c ? CATEGORY_META[c].bgClass : 'status-draft'}`}
                      style={{ cursor: 'pointer', padding: '2px 7px', fontSize: 10.5 }}
                      onClick={() => setCatFilter(catFilter === c ? 'all' : c)}
                    >
                      {CATEGORY_META[c].label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${isExploreOpen ? 'btn-secondary' : 'btn-primary'}`}
                  style={{ height: 26, padding: '0 9px', fontSize: 11.5, flexShrink: 0 }}
                  onClick={() => {
                    onChangePanelMode(isExploreOpen ? 'itinerary' : 'explore')
                  }}
                >
                  {isExploreOpen ? (
                    <>
                      <X size={12} /> {lang === 'en' ? 'Close Explore' : lang === 'ja' ? '探索を閉じる' : '收起探索'}
                    </>
                  ) : (
                    <>
                      <Plus size={12} /> {lang === 'en' ? 'Add' : lang === 'ja' ? '追加' : '添加'}
                    </>
                  )}
                </button>
              </div>

              {scheduledStops.length === 0 ? (
                <div className="empty-state" style={{ padding: '24px 12px' }}>
                  <MapPin size={24} style={{ color: 'var(--accent-terracotta)' }} />
                  <div style={{ fontSize: 14, fontWeight: 500 }}>还没有排入日程</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    在地图上选点或切到「探索」搜索好去处。
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <button className="btn btn-primary btn-sm" onClick={onOpenImport}>
                      导入地点
                    </button>
                    <button className="btn btn-secondary btn-sm" onClick={() => onChangePanelMode('explore')}>
                      去探索
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mw-stops-wrap">
                  {displayedDays.map((d) => {
                    const dayStays = getDayStays(scheduledStops, d)
                    const dayTransits = getDayTransits(scheduledStops, d)
                    const showStays = catFilter === 'all' || catFilter === 'stay'
                    const showTransits = catFilter === 'all' || catFilter === 'transit'
                    const dayStops = scheduledStops
                      .filter((s) => s.dayIndex === d && isSightStop(s))
                      .filter((s) => catFilter === 'all' || s.category === catFilter)
                      .sort((a, b) => a.order - b.order)
                    const hasAnyContent =
                      dayStops.length > 0 ||
                      (showStays && Boolean(dayStays.departureStay)) ||
                      (showTransits && dayTransits.length > 0)
                    if (catFilter !== 'all' && !hasAnyContent) return null
                    const color = getDayColor(d)
                    const dateStr = addDays(trip.startDate, d)
                    const depStay = showStays ? dayStays.departureStay : null
                    const eveStay = showStays ? dayStays.eveningStay : null
                    const depIsCheckIn = depStay ? getStayRange(depStay)[0] === d : false
                    const depIsCheckOut = depStay
                      ? getStayRange(depStay)[1] === d && getStayNights(depStay) > 0
                      : false
                    const depTag = depIsCheckOut
                      ? `退房${depStay?.endTime ? ` ${depStay.endTime}` : ''}`
                      : depIsCheckIn
                        ? `入住${depStay?.startTime ? ` ${depStay.startTime}` : ''}`
                        : '出发住宿'
                    const isSwitchHotelDay =
                      Boolean(depStay && eveStay && depStay.id !== eveStay.id)
                    const showReturnRow =
                      Boolean(eveStay) &&
                      !isSwitchHotelDay &&
                      dayStops.length > 0 &&
                      !(eveStay && getStayRange(eveStay)[1] === d && getStayNights(eveStay) > 0)
                    return (
                      <div
                        key={d}
                        className={`mw-day-section ${dragOverDay === d ? 'drop-over' : ''}`}
                        onDragOver={(e) => {
                          e.preventDefault()
                          if (dragOverDay !== d) setDragOverDay(d)
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                            setDragOverDay(null)
                          }
                        }}
                        onDrop={(e) => {
                          const rawPlace = e.dataTransfer.getData('application/x-tb-place')
                          if (rawPlace) {
                            e.preventDefault()
                            try {
                              onQuickAddPlace(JSON.parse(rawPlace) as ExplorePlace, d)
                            } catch {
                              // ignore invalid payload
                            }
                            setDragOverDay(null)
                          }
                        }}
                      >
                        {activeDay === 'all' && (
                          <div className="mw-day-section-head">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <span className="day-color-dot" style={{ background: color }} />
                              <strong>Day {d + 1}</strong>
                              <span className="tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                                {formatShortDate(dateStr)} {getWeekdayLabel(dateStr)}
                              </span>
                            </span>
                            <span style={{ color: 'var(--ink-muted)', fontSize: 11 }}>{dayStops.length} 处</span>
                          </div>
                        )}

                        {/* Top daily accommodation bar */}
                        {depStay && (
                          <div
                            className={`stay-banner-row ${selectedStopId === depStay.id ? 'selected' : ''}`}
                            onClick={() => onSelectStop(depStay.id)}
                          >
                            <BedDouble size={13.5} style={{ color: '#2D5A4A', flexShrink: 0 }} />
                            <div className="stay-banner-main">
                              <span className="stay-banner-title">{depStay.title}</span>
                              <span className="stay-banner-meta">
                                {depTag}
                                {getStayNights(depStay) > 0 ? ` · ${getStayNights(depStay)}晚` : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="mw-inline-btn"
                              onClick={(e) => {
                                e.stopPropagation()
                                onEditStop(depStay)
                              }}
                              title="编辑住宿"
                            >
                              <Pencil size={11.5} />
                            </button>
                          </div>
                        )}

                        {/* Long-haul transit ticket strips (flight / train / ferry) */}
                        {showTransits &&
                          dayTransits.map((tr) => {
                            const tm = getTransitMeta(tr)
                            const [tStart, tEnd] = getTransitSpan(tr)
                            const isCrossDay = tEnd > tStart
                            const spanLabel = isCrossDay
                              ? `D${tStart + 1}→D${tEnd + 1}`
                              : tr.endTime
                                ? `${tr.startTime}–${tr.endTime}`
                                : tr.startTime
                            const fMeta = tr.flight ? getFlightAlertMeta(tr.flight) : null
                            const abnormal = isFlightAbnormal(tr.flight)
                            return (
                              <div
                                key={`${tr.id}-${d}`}
                                className={`transit-ticket-row ${selectedStopId === tr.id ? 'selected' : ''} ${
                                  abnormal ? 'flight-abnormal' : ''
                                }`}
                                style={{
                                  borderLeftColor: abnormal ? fMeta?.color || '#d97706' : tm.color,
                                }}
                                onClick={() => onSelectStop(tr.id)}
                              >
                                <span className="transit-ticket-emoji" aria-hidden="true">
                                  {tm.emoji}
                                </span>
                                <div className="transit-ticket-main">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                                    <span className="transit-ticket-title">{tr.title}</span>
                                    {fMeta && (
                                      <span
                                        className="flight-status-pill"
                                        style={{
                                          background: fMeta.bg,
                                          color: fMeta.color,
                                          borderColor: fMeta.border,
                                        }}
                                      >
                                        {abnormal && <AlertTriangle size={9.5} />}
                                        {fMeta.label}
                                      </span>
                                    )}
                                  </div>
                                  <div className="transit-ticket-meta tabular-nums">
                                    <span>{tr.flight?.flightNumber || tm.label}</span>
                                    <span>·</span>
                                    <span>{spanLabel}</span>
                                    {tr.flight?.depTerminal ? (
                                      <span>· {tr.flight.depTerminal}</span>
                                    ) : null}
                                    {isCrossDay && tr.endTime ? <span>· 抵 {tr.endTime}</span> : null}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="mw-inline-btn"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    onEditStop(tr)
                                  }}
                                  title="查看 / 查询实时航班"
                                >
                                  <Pencil size={11.5} />
                                </button>
                              </div>
                            )
                          })}

                        <div className="mw-stop-list">
                          {dayStops.map((stop, idx) => {
                            const prev = idx > 0 ? dayStops[idx - 1] : depStay
                            const isFromStay = idx === 0 && Boolean(depStay)
                            const distKm = prev
                              ? Math.round(haversineKm(prev.lat, prev.lng, stop.lat, stop.lng) * 100) / 100
                              : 0
                            const estMin = prev
                              ? Math.max(4, Math.round((distKm * 1.25) / modeMeta.avgSpeedKmh * 60) + (travelMode === 'rail' ? 4 : travelMode === 'bus' ? 5 : 0))
                              : 0
                            const cat = CATEGORY_META[stop.category]
                            const st = STATUS_META[stop.status]
                            return (
                              <div key={stop.id}>
                                {prev && distKm > 0.05 && (
                                  <div className="transit-connector" style={{ gap: 6, margin: '2px 0' }}>
                                    <span className="transit-line" />
                                    <span
                                      className="badge status-planned tabular-nums"
                                      style={{ fontSize: 10.5, padding: '1px 7px', color: modeMeta.color }}
                                    >
                                      <ModeIcon size={10.5} /> {isFromStay ? '从住宿出发 · ' : ''}
                                      {modeMeta.label} {estMin}分 · {distKm.toFixed(1)}km
                                    </span>
                                  </div>
                                )}
                                <article
                                  className={`mw-stop-card ${selectedStopId === stop.id ? 'selected' : ''} ${
                                    stop.status === 'done' ? 'done' : ''
                                  } ${dragOverId === stop.id ? 'drag-over' : ''}`}
                                  draggable
                                  onDragStart={() => setDraggingId(stop.id)}
                                  onDragOver={(e) => {
                                    e.preventDefault()
                                    if (dragOverId !== stop.id) setDragOverId(stop.id)
                                  }}
                                  onDragLeave={() => setDragOverId(null)}
                                  onDrop={(e) => {
                                    e.preventDefault()
                                    if (draggingId && draggingId !== stop.id) {
                                      const dragged = trip.stops.find((s) => s.id === draggingId)
                                      if (dragged && dragged.dayIndex === stop.dayIndex) {
                                        onReorderStops(d, draggingId, stop.id)
                                      } else if (dragged) {
                                        onMoveStopToDay(draggingId, stop.dayIndex)
                                      }
                                    }
                                    setDraggingId(null)
                                    setDragOverId(null)
                                  }}
                                  onDragEnd={() => {
                                    setDraggingId(null)
                                    setDragOverId(null)
                                    setDragOverDay(null)
                                  }}
                                  onClick={() => onSelectStop(stop.id)}
                                >
                                  <div className="stop-index-col" style={{ gap: 2 }}>
                                    <div className="stop-marker-badge" style={{ background: color, width: 22, height: 22, fontSize: 11 }}>
                                      {idx + 1}
                                    </div>
                                    <GripVertical size={12} className="stop-drag-handle" />
                                  </div>
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                                      <div className="mw-stop-title">{stop.title}</div>
                                      <span className={`badge ${cat.bgClass}`} style={{ fontSize: 10, padding: '1px 6px', flexShrink: 0 }}>
                                        {cat.label}
                                      </span>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                                      <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                        <Clock size={11} />
                                        {stop.endTime ? `${stop.startTime}–${stop.endTime}` : `${stop.startTime} · ${formatDuration(stop.durationMinutes)}`}
                                      </span>
                                      <span className={`badge ${st.badgeClass}`} style={{ fontSize: 10, padding: '0px 5px' }}>
                                        {st.label}
                                      </span>
                                    </div>
                                    {stop.notes && (
                                      <div className="mw-stop-notes">{stop.notes}</div>
                                    )}
                                    <div className="mw-stop-actions" onClick={(e) => e.stopPropagation()}>
                                      <button
                                        type="button"
                                        className="mw-inline-btn"
                                        onClick={() => onToggleDone(stop.id)}
                                      >
                                        {stop.status === 'done' ? (
                                          <CheckCircle2 size={13} style={{ color: 'var(--accent-pine)' }} />
                                        ) : (
                                          <Circle size={13} />
                                        )}
                                        {stop.status === 'done' ? '已完成' : '标记完成'}
                                      </button>
                                      <button
                                        type="button"
                                        className="icon-btn"
                                        style={{ width: 24, height: 24 }}
                                        onClick={() => onEditStop(stop)}
                                        aria-label="编辑"
                                      >
                                        <Pencil size={12.5} />
                                      </button>
                                    </div>
                                  </div>
                                </article>
                              </div>
                            )
                          })}
                        </div>
                        {isSwitchHotelDay && eveStay ? (
                          <div
                            className={`stay-banner-row ${selectedStopId === eveStay.id ? 'selected' : ''}`}
                            style={{ marginTop: 6, marginBottom: 0 }}
                            onClick={() => onSelectStop(eveStay.id)}
                          >
                            <BedDouble size={13.5} style={{ color: '#2D5A4A', flexShrink: 0 }} />
                            <div className="stay-banner-main">
                              <span className="stay-banner-title">{eveStay.title}</span>
                              <span className="stay-banner-meta">
                                入住{eveStay.startTime ? ` ${eveStay.startTime}` : ''}
                                {getStayNights(eveStay) > 0 ? ` · ${getStayNights(eveStay)}晚` : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="mw-inline-btn"
                              onClick={(e) => {
                                e.stopPropagation()
                                onEditStop(eveStay)
                              }}
                              title="编辑入住住宿"
                            >
                              <Pencil size={11.5} />
                            </button>
                          </div>
                        ) : showReturnRow && eveStay ? (
                          <div
                            className="stay-return-row"
                            onClick={() => onSelectStop(eveStay.id)}
                          >
                            <CornerDownLeft size={12} />
                            <span>返回 {eveStay.title}</span>
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
            {/* Mobile-only explore view inside bottom sheet */}
            <div className="mw-explore-mobile-pane">
              <div className="mw-explore-drawer-head" style={{ padding: '4px 0 8px', marginBottom: 8 }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Compass size={14} style={{ color: 'var(--accent-terracotta)' }} />
                  <span className="mw-explore-drawer-title" style={{ fontSize: 13.5 }}>发现探索</span>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
                  onClick={() => onChangePanelMode('itinerary')}
                >
                  <X size={12} /> 收起探索
                </button>
              </div>
              {renderExploreBody()}
            </div>
          </div>
        </aside>

        {/* Desktop side-by-side floating search & candidate drawer */}
        {isExploreOpen && !panelCollapsed && (
          <aside
            className="mw-explore-drawer"
            aria-label="发现探索与候选栏"
          >
            <div className="mw-explore-drawer-head">
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <Compass size={15} style={{ color: 'var(--accent-terracotta)', flexShrink: 0 }} />
                <span className="mw-explore-drawer-title">发现探索</span>
                {explorePlaces.length > 0 && (
                  <span className="mw-explore-count tabular-nums">{explorePlaces.length}</span>
                )}
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => onChangePanelMode('itinerary')}
                title="关闭探索栏"
                aria-label="关闭探索栏"
              >
                <X size={15} />
              </button>
            </div>
            <div className="mw-explore-drawer-body">{renderExploreBody()}</div>
          </aside>
        )}
      </div>
    </div>
  )
}
