import { useMemo, useState } from 'react'
import {
  Bike,
  Bus,
  Car,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  Footprints,
  GripVertical,
  MapPin,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  TrainFront,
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
  addDays,
  CATEGORY_META,
  formatCurrency,
  formatDuration,
  formatShortDate,
  getDayColor,
  getWeekdayLabel,
  haversineKm,
  STATUS_META,
} from '../utils/format'
import { MESSAGES, type AppLang } from '../utils/i18n'
import {
  buildGoogleMapsDirectionsUrl,
  formatRouteDuration,
  TRAVEL_MODE_META,
} from '../utils/routing'
import { MapSearchBox, type MapSearchJumpTarget } from './MapSearchBox'
import { MapView } from './MapView'

interface ItineraryViewProps {
  lang?: AppLang
  trip: Trip
  activeDay: number | 'all' | 'draft'
  selectedStopId: string | null
  mapEngine: MapEngine
  travelMode: TravelMode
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
}

const MODE_ICON: Record<TravelMode, typeof Car> = {
  driving: Car,
  walking: Footprints,
  cycling: Bike,
  rail: TrainFront,
  bus: Bus,
}

export function ItineraryView({
  lang = 'zh-CN',
  trip,
  activeDay,
  selectedStopId,
  mapEngine,
  travelMode,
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
}: ItineraryViewProps) {
  const t = MESSAGES[lang]
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [dragOverDay, setDragOverDay] = useState<number | 'draft' | null>(null)
  const [catFilter, setCatFilter] = useState<PlaceCategory | 'all'>('all')
  const [routeInfo, setRouteInfo] = useState<RouteResult | null>(null)
  const [routeLoading, setRouteLoading] = useState(false)
  const [mapMaximized, setMapMaximized] = useState(false)
  const [focusPoint, setFocusPoint] = useState<MapSearchJumpTarget | null>(null)

  const mapStops = useMemo(() => trip.stops.filter((s) => s.dayIndex >= 0), [trip.stops])

  const poolStops = trip.stops.filter((s) => s.dayIndex < 0)
  const currentDayForAdd = activeDay === 'all' ? 0 : activeDay === 'draft' ? 0 : activeDay

  const displayedDays: number[] =
    activeDay === 'all' || activeDay === 'draft'
      ? Array.from({ length: trip.days }, (_, i) => i)
      : [activeDay]

  const modeMeta = TRAVEL_MODE_META[travelMode]
  const ModeIcon = MODE_ICON[travelMode]

  // Categories actually present in scheduled stops for clean filter bar
  const usedCategories = Array.from(
    new Set(trip.stops.filter((s) => s.dayIndex >= 0).map((s) => s.category)),
  )

  return (
    <div className="itinerary-layout view-enter">
      {/* Left: Real Day tabs (drag-drop targets) + 想去清单 pool + calm timeline cards */}
      <div className="itinerary-panel">
        <div className="day-rail" role="tablist" aria-label="选择日程">
          <button
            className={`day-chip ${activeDay === 'all' ? 'active' : ''}`}
            onClick={() => onChangeDay('all')}
          >
            <span className="day-chip-num">ALL</span>
            <span className="day-chip-date">{t.allDays}</span>
            <span className="day-chip-count">{trip.stops.filter((s) => s.dayIndex >= 0).length} 处</span>
          </button>

          {Array.from({ length: trip.days }).map((_, d) => {
            const count = trip.stops.filter((s) => s.dayIndex === d).length
            const dateStr = addDays(trip.startDate, d)
            return (
              <button
                key={d}
                className={`day-chip ${activeDay === d ? 'active' : ''} ${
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
                  if (draggingId) onMoveStopToDay(draggingId, d)
                  setDraggingId(null)
                  setDragOverDay(null)
                }}
              >
                <span className="day-chip-num" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span className="day-color-dot" style={{ background: getDayColor(d) }} />
                  DAY {d + 1}
                </span>
                <span className="day-chip-date tabular-nums">
                  {formatShortDate(dateStr)} {getWeekdayLabel(dateStr)}
                </span>
                <span className="day-chip-count">{count} 处</span>
              </button>
            )
          })}
        </div>

        {/* Collected Places Pool (想去清单) — always visible when places are collected, drag straight into any Day tab */}
        <div
          className={`pool-tray ${dragOverDay === 'draft' ? 'drop-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setDragOverDay('draft')
          }}
          onDragLeave={() => setDragOverDay(null)}
          onDrop={(e) => {
            e.preventDefault()
            if (draggingId) onMoveStopToDay(draggingId, -1)
            setDraggingId(null)
            setDragOverDay(null)
          }}
        >
          <div className="pool-tray-head">
            <span className="pool-tray-title">
              想去清单 <span className="tabular-nums">({poolStops.length})</span>
            </span>
            <button
              className="btn btn-ghost btn-sm"
              style={{ height: 26, padding: '0 8px', fontSize: 12 }}
              onClick={() => onAddStop(-1)}
            >
              <Plus size={13} /> 收集地点
            </button>
          </div>
          {poolStops.length === 0 ? (
            <div className="pool-tray-empty">
              在地图上点击或搜索「+」收集想去的地方，再拖进上方任意一天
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
                  title="拖到上方 Day 标签即可排入日程"
                >
                  <span
                    className="day-color-dot"
                    style={{ background: CATEGORY_META[p.category].color }}
                  />
                  <span className="pool-chip-title">{p.title}</span>
                  <button
                    type="button"
                    className="pool-chip-add"
                    title={`放入 Day ${currentDayForAdd + 1}`}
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

        {/* Category filter bar */}
        {usedCategories.length > 1 && (
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 4 }}>
            <button
              className={`badge ${catFilter === 'all' ? 'status-done' : 'status-planned'}`}
              style={{ cursor: 'pointer', padding: '4px 10px' }}
              onClick={() => setCatFilter('all')}
            >
              全部 ({trip.stops.filter((s) => s.dayIndex >= 0).length})
            </button>
            {usedCategories.map((c) => {
              const count = trip.stops.filter((s) => s.dayIndex >= 0 && s.category === c).length
              return (
                <button
                  key={c}
                  className={`badge ${catFilter === c ? CATEGORY_META[c].bgClass : 'status-planned'}`}
                  style={{
                    cursor: 'pointer',
                    padding: '4px 10px',
                    border: catFilter === c ? `1px solid ${CATEGORY_META[c].color}55` : '1px solid transparent',
                  }}
                  onClick={() => setCatFilter(catFilter === c ? 'all' : c)}
                >
                  {CATEGORY_META[c].label} {count}
                </button>
              )
            })}
          </div>
        )}

        <div className="itinerary-toolbar">
          <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-secondary)' }}>
            {activeDay === 'all' || activeDay === 'draft'
              ? `已排日程 · ${trip.stops.filter((s) => s.dayIndex >= 0).length} 处`
              : `Day ${activeDay + 1} · ${formatShortDate(addDays(trip.startDate, activeDay))}`}
          </div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => onAddStop(currentDayForAdd)}
            id="btn-add-stop"
          >
            <Plus size={14} /> {t.addPlace}
          </button>
        </div>

        {trip.stops.filter((s) => s.dayIndex >= 0).length === 0 ? (
          <div className="empty-state">
            <MapPin size={26} style={{ color: 'var(--accent-terracotta)' }} />
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 17, fontWeight: 500 }}>
              还没有排入具体日程
            </h3>
            <p style={{ color: 'var(--ink-muted)', maxWidth: 300, fontSize: 13 }}>
              从上方「想去清单」拖入某一天，或在地图上直接挑选地点。
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button className="btn btn-primary btn-sm" onClick={onOpenImport}>
                导入地点
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => onAddStop(0)}>
                添加第一站
              </button>
            </div>
          </div>
        ) : (
          displayedDays.map((d) => {
            const isDraft = d < 0
            const dayStops = trip.stops
              .filter((s) => (isDraft ? s.dayIndex < 0 : s.dayIndex === d))
              .filter((s) => (catFilter === 'all' ? true : s.category === catFilter))
              .sort((a, b) => a.order - b.order)
            const color = isDraft ? '#9C422C' : getDayColor(d)
            const dateStr = isDraft ? '' : addDays(trip.startDate, d)

            return (
              <section key={d} style={{ marginBottom: 14 }}>
                {(activeDay === 'all' || isDraft) && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      margin: '8px 2px 8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="day-color-dot" style={{ background: color, width: 9, height: 9 }} />
                      <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 16 }}>
                        {isDraft
                          ? `待排期 · Draft 备选清单`
                          : `Day ${d + 1} · ${formatShortDate(dateStr)} ${getWeekdayLabel(dateStr)}`}
                      </h3>
                    </div>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => onAddStop(d)}
                    >
                      <Plus size={13} /> 添加
                    </button>
                  </div>
                )}

                {dayStops.length === 0 ? (
                  <div
                    style={{
                      padding: '16px',
                      borderRadius: 'var(--radius-md)',
                      border: '1px dashed var(--border-default)',
                      color: 'var(--ink-muted)',
                      fontSize: 12.5,
                      textAlign: 'center',
                    }}
                  >
                    {isDraft
                      ? '暂无收集地点。点击地图任意位置或点「+」即可先放这里，再拖入具体日期。'
                      : '这一天暂无安排，可将下方卡片直接拖至上方日期标签。'}
                  </div>
                ) : (
                  <div className="stop-list">
                    {dayStops.map((stop, idx) => {
                      const prev = idx > 0 ? dayStops[idx - 1] : null
                      const distKm =
                        prev && !isDraft
                          ? Math.round(haversineKm(prev.lat, prev.lng, stop.lat, stop.lng) * 100) / 100
                          : 0
                      const estMin = prev
                        ? Math.max(4, Math.round((distKm * 1.25 / modeMeta.avgSpeedKmh) * 60) + (travelMode === 'rail' ? 4 : travelMode === 'bus' ? 5 : 0))
                        : 0
                      const cat = CATEGORY_META[stop.category]
                      const st = STATUS_META[stop.status]
                      const isCrossDay =
                        stop.endDayIndex !== undefined && stop.endDayIndex !== stop.dayIndex

                      return (
                        <div key={stop.id}>
                          {prev && !isDraft && (
                            <div className="transit-connector" style={{ gap: 7 }}>
                              <span className="transit-line" />
                              <span
                                className="badge status-planned tabular-nums"
                                style={{
                                  fontSize: 11,
                                  padding: '2px 8px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  color: modeMeta.color,
                                }}
                              >
                                <ModeIcon size={11.5} />
                                {modeMeta.label}约 {estMin} 分钟 · {distKm.toFixed(1)} km
                              </span>
                            </div>
                          )}

                          <article
                            className={`stop-card ${selectedStopId === stop.id ? 'selected' : ''} ${
                              stop.status === 'done' ? 'done' : ''
                            } ${draggingId === stop.id ? 'dragging' : ''} ${
                              dragOverId === stop.id ? 'drag-over' : ''
                            }`}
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
                            <div className="stop-index-col">
                              <div className="stop-marker-badge" style={{ background: color }}>
                                {isDraft ? '·' : idx + 1}
                              </div>
                              <GripVertical size={14} className="stop-drag-handle" />
                            </div>

                            <div className="stop-body">
                              <div className="stop-top">
                                <div style={{ minWidth: 0 }}>
                                  <div className="stop-title">{stop.title}</div>
                                  {stop.subtitle && (
                                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 1 }}>
                                      {stop.subtitle}
                                    </div>
                                  )}
                                </div>
                                <span className={`badge ${cat.bgClass}`}>{cat.label}</span>
                              </div>

                              <div className="stop-time-row">
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} className="tabular-nums">
                                  <Clock size={12.5} style={{ opacity: 0.7 }} />
                                  {isDraft
                                    ? '未安排时间'
                                    : isCrossDay
                                      ? `Day ${stop.dayIndex + 1} ${stop.startTime} → Day ${(stop.endDayIndex ?? stop.dayIndex) + 1} ${stop.endTime || stop.startTime}`
                                      : stop.endTime
                                        ? `${stop.startTime}–${stop.endTime}`
                                        : `${stop.startTime} · ${formatDuration(stop.durationMinutes)}`}
                                </span>
                                <span className={`badge ${st.badgeClass}`}>{st.label}</span>
                                {isCrossDay && (
                                  <span className="badge cat-transit" style={{ fontSize: 10.5 }}>
                                    跨天交通
                                  </span>
                                )}
                                {stop.assignees && stop.assignees.length > 0 && (
                                  <span className="badge status-planned" style={{ fontSize: 10.5 }}>
                                    {stop.assignees.join(' · ')}
                                  </span>
                                )}
                                {stop.cost ? (
                                  <span className="tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                                    {formatCurrency(stop.cost, stop.currency || trip.currency)}
                                  </span>
                                ) : null}
                              </div>

                              {stop.notes && <p className="stop-notes">{stop.notes}</p>}

                              <div className="stop-actions" onClick={(e) => e.stopPropagation()}>
                                <div className="stop-actions-left">
                                  <button
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => onToggleDone(stop.id)}
                                    style={{
                                      color: stop.status === 'done' ? 'var(--accent-pine)' : 'var(--ink-secondary)',
                                      padding: '0 8px',
                                      height: 28,
                                    }}
                                  >
                                    {stop.status === 'done' ? (
                                      <CheckCircle2 size={14} />
                                    ) : (
                                      <Circle size={14} />
                                    )}
                                    <span>{stop.status === 'done' ? '已完成' : '标记完成'}</span>
                                  </button>
                                </div>
                                <div className="stop-actions-right">
                                  {stop.googleMapsUrl && (
                                    <a
                                      href={stop.googleMapsUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="icon-btn"
                                      style={{ width: 28, height: 28 }}
                                      title="在 Google Maps 打开"
                                    >
                                      <ExternalLink size={13.5} />
                                    </a>
                                  )}
                                  <button
                                    className="icon-btn"
                                    style={{ width: 28, height: 28 }}
                                    onClick={() => onEditStop(stop)}
                                    title="编辑时间 / 分类 / 负责人"
                                  >
                                    <Pencil size={13.5} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </article>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            )
          })
        )}
      </div>

      {/* Right: Dual-engine map with search-jump, maximize fullscreen, and instant right-click add */}
      <div className={`map-sticky-card ${mapMaximized ? 'maximized' : ''}`}>
        <div className="map-overlay-bar" style={{ flexWrap: 'wrap' }}>
          {/* Travel mode switcher (default transit) */}
          <div className="map-seg-pill" role="group" aria-label="Travel mode">
            {(
              [
                ['rail', '轨道', TrainFront],
                ['bus', '公交', Bus],
                ['driving', t.modeDriving, Car],
                ['walking', t.modeWalking, Footprints],
                ['cycling', t.modeCycling, Bike],
              ] as const
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                id={`btn-mode-${mode}`}
                className={`map-seg-btn ${travelMode === mode ? 'active' : ''}`}
                onClick={() => onChangeTravelMode(mode)}
                title={TRAVEL_MODE_META[mode].description}
              >
                <Icon size={12.5} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {/* Map engine switcher: Google Maps (default) vs OSM */}
            <div className="map-seg-pill" role="group" aria-label="Map engine">
              <button
                id="btn-engine-google"
                className={`map-seg-btn ${mapEngine === 'google' ? 'active' : ''}`}
                onClick={() => onChangeMapEngine('google')}
              >
                {t.mapGoogle}
              </button>
              <button
                id="btn-engine-osm"
                className={`map-seg-btn ${mapEngine === 'osm' ? 'active' : ''}`}
                onClick={() => onChangeMapEngine('osm')}
              >
                {t.mapOsm}
              </button>
            </div>

            <button
              id="btn-map-maximize"
              className="map-pill"
              style={{ padding: '6px 9px' }}
              onClick={() => setMapMaximized((v) => !v)}
              title={mapMaximized ? '还原地图' : '最大化地图浏览'}
            >
              {mapMaximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          </div>
        </div>

        <MapSearchBox
          centerLat={
            trip.stops.length
              ? trip.stops.reduce((s, x) => s + x.lat, 0) / trip.stops.length
              : 35.004
          }
          centerLng={
            trip.stops.length
              ? trip.stops.reduce((s, x) => s + x.lng, 0) / trip.stops.length
              : 135.768
          }
          placeholder={
            lang === 'en'
              ? 'Search area or place, tap map to add…'
              : lang === 'ja'
                ? 'エリアや場所を検索、地図をタップして追加…'
                : '搜索区域或地点，点击地图任意位置添加…'
          }
          onJumpToPlace={(target) => setFocusPoint({ ...target })}
          onPickPlace={(place) => onQuickAddPlace(place, -1)}
        />

        <MapView
          stops={mapStops}
          activeDay={activeDay === 'draft' ? 'all' : activeDay}
          selectedStopId={selectedStopId}
          focusPoint={focusPoint}
          isMaximized={mapMaximized}
          onSelectStop={onSelectStop}
          onPickCoordinate={(place) => onQuickAddPlace(place, -1)}
          mapEngine={mapEngine}
          travelMode={travelMode}
          onRouteLoaded={(res, loading) => {
            setRouteLoading(loading)
            if (res) setRouteInfo(res)
          }}
        />

        <div className="map-legend" style={{ flexWrap: 'wrap', maxWidth: '72%' }}>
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
              } ${modeMeta.color}`,
              display: 'inline-block',
            }}
          />
          <span className="tabular-nums" style={{ fontWeight: 500, color: 'var(--ink-primary)' }}>
            {routeLoading
              ? t.routingLoading
              : routeInfo
                ? `${modeMeta.label} · ${routeInfo.distanceKm} km · ${formatRouteDuration(routeInfo.durationMin)}${
                    routeInfo.isFallback ? ' (~)' : ''
                  }`
                : modeMeta.label}
          </span>
          {trip.stops.filter((s) => s.dayIndex >= 0).length >= 2 && (
            <a
              href={buildGoogleMapsDirectionsUrl(
                activeDay === 'all' || activeDay === 'draft'
                  ? trip.stops.filter((s) => s.dayIndex === 0).sort((a, b) => a.order - b.order)
                  : trip.stops.filter((s) => s.dayIndex === activeDay).sort((a, b) => a.order - b.order),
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
              {t.navNavigate} <ExternalLink size={11} />
            </a>
          )}
        </div>
      </div>
    </div>
  )
}
