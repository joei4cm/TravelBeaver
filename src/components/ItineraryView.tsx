import { useState } from 'react'
import {
  Bike,
  Car,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  Footprints,
  GripVertical,
  MapPin,
  Pencil,
  Plus,
  TrainFront,
} from 'lucide-react'
import type { ExplorePlace, MapEngine, RouteResult, TravelMode, TravelStop, Trip } from '../types/travel'
import { addDays, CATEGORY_META, formatCurrency, formatDuration, formatShortDate, getDayColor, getWeekdayLabel, haversineKm, STATUS_META } from '../utils/format'
import { MESSAGES, type AppLang } from '../utils/i18n'
import {
  buildGoogleMapsDirectionsUrl,
  formatRouteDuration,
  TRAVEL_MODE_META,
} from '../utils/routing'
import { MapSearchBox } from './MapSearchBox'
import { MapView } from './MapView'

interface ItineraryViewProps {
  lang?: AppLang
  trip: Trip
  activeDay: number | 'all'
  selectedStopId: string | null
  mapEngine: MapEngine
  travelMode: TravelMode
  onChangeMapEngine: (engine: MapEngine) => void
  onChangeTravelMode: (mode: TravelMode) => void
  onChangeDay: (day: number | 'all') => void
  onSelectStop: (stopId: string) => void
  onToggleDone: (stopId: string) => void
  onEditStop: (stop: TravelStop) => void
  onAddStop: (dayIndex: number) => void
  onPickSearchedPlace: (place: ExplorePlace, dayIndex: number) => void
  onReorderStops: (dayIndex: number, fromId: string, toId: string) => void
  onOpenImport: () => void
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
  onPickSearchedPlace,
  onReorderStops,
  onOpenImport,
}: ItineraryViewProps) {
  const t = MESSAGES[lang]
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [routeInfo, setRouteInfo] = useState<RouteResult | null>(null)
  const [routeLoading, setRouteLoading] = useState(false)

  const displayedDays =
    activeDay === 'all'
      ? Array.from({ length: trip.days }, (_, i) => i)
      : [activeDay]

  const currentDayForAdd = activeDay === 'all' ? 0 : activeDay

  return (
    <div className="itinerary-layout view-enter">
      {/* Left: Day rail & timeline cards */}
      <div className="itinerary-panel">
        <div className="day-rail" role="tablist" aria-label="选择日程">
          <button
            className={`day-chip ${activeDay === 'all' ? 'active' : ''}`}
            onClick={() => onChangeDay('all')}
          >
            <span className="day-chip-num">ALL</span>
            <span className="day-chip-date">全部日程</span>
            <span className="day-chip-count">{trip.stops.length} 处地点</span>
          </button>

          {Array.from({ length: trip.days }).map((_, d) => {
            const count = trip.stops.filter((s) => s.dayIndex === d).length
            const dateStr = addDays(trip.startDate, d)
            return (
              <button
                key={d}
                className={`day-chip ${activeDay === d ? 'active' : ''}`}
                onClick={() => onChangeDay(d)}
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

        <div className="itinerary-toolbar">
          <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
            {activeDay === 'all'
              ? `共 ${trip.days} 天行程 · 拖拽卡片可调整当天顺序`
              : `Day ${activeDay + 1} · ${addDays(trip.startDate, activeDay)} (${getWeekdayLabel(addDays(trip.startDate, activeDay))})`}
          </div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => onAddStop(currentDayForAdd)}
            id="btn-add-stop"
          >
            <Plus size={14} /> 添加地点
          </button>
        </div>

        {trip.stops.length === 0 ? (
          <div className="empty-state">
            <MapPin size={28} style={{ color: 'var(--accent-terracotta)' }} />
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 18 }}>
              这份行程还是空白的
            </h3>
            <p style={{ color: 'var(--ink-muted)', maxWidth: 320, fontSize: 13 }}>
              粘贴你的 Google Maps 地点链接或加载模板，立即自动生成路线与日程安排。
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button className="btn btn-primary btn-sm" onClick={onOpenImport}>
                导入 Google Maps 地点
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => onAddStop(0)}>
                手动添加
              </button>
            </div>
          </div>
        ) : (
          displayedDays.map((d) => {
            const dayStops = trip.stops
              .filter((s) => s.dayIndex === d)
              .sort((a, b) => a.order - b.order)
            const color = getDayColor(d)
            const dateStr = addDays(trip.startDate, d)

            return (
              <section key={d} style={{ marginBottom: 14 }}>
                {activeDay === 'all' && (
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
                      <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 16.5 }}>
                        Day {d + 1} · {formatShortDate(dateStr)} {getWeekdayLabel(dateStr)}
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
                      padding: '18px 16px',
                      borderRadius: 'var(--radius-md)',
                      border: '1px dashed var(--border-default)',
                      color: 'var(--ink-muted)',
                      fontSize: 12.5,
                      textAlign: 'center',
                    }}
                  >
                    这一天暂无安排，自由留白或点击「添加地点」。
                  </div>
                ) : (
                  <div className="stop-list">
                    {dayStops.map((stop, idx) => {
                      const prev = idx > 0 ? dayStops[idx - 1] : null
                      const distKm = prev
                        ? Math.round(haversineKm(prev.lat, prev.lng, stop.lat, stop.lng) * 10) / 10
                        : 0
                      const cat = CATEGORY_META[stop.category]
                      const st = STATUS_META[stop.status]

                      return (
                        <div key={stop.id}>
                          {prev && (
                            <div className="transit-connector">
                              <span className="transit-line" />
                              <span className="tabular-nums">
                                直线约 {distKm} km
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
                                onReorderStops(d, draggingId, stop.id)
                              }
                              setDraggingId(null)
                              setDragOverId(null)
                            }}
                            onDragEnd={() => {
                              setDraggingId(null)
                              setDragOverId(null)
                            }}
                            onClick={() => onSelectStop(stop.id)}
                          >
                            <div className="stop-index-col">
                              <div
                                className="stop-marker-badge"
                                style={{ background: color }}
                              >
                                {idx + 1}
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
                                  {stop.startTime} · {formatDuration(stop.durationMinutes)}
                                </span>
                                <span className={`badge ${st.badgeClass}`}>{st.label}</span>
                                {stop.cost ? (
                                  <span className="tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                                    {formatCurrency(stop.cost, stop.currency || trip.currency)}
                                  </span>
                                ) : null}
                              </div>

                              {stop.notes && <p className="stop-notes">{stop.notes}</p>}

                              <div
                                className="stop-actions"
                                onClick={(e) => e.stopPropagation()}
                              >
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
                                    title="编辑地点"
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

      {/* Right: Sticky interactive dual-engine map with real road routing */}
      <div className="map-sticky-card">
        <div className="map-overlay-bar" style={{ flexWrap: 'wrap' }}>
          {/* Travel mode switcher */}
          <div className="map-seg-pill" role="group" aria-label="Travel mode">
            {(
              [
                ['driving', t.modeDriving, Car],
                ['walking', t.modeWalking, Footprints],
                ['cycling', t.modeCycling, Bike],
                ['transit', t.modeTransit, TrainFront],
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

          {/* Map engine switcher: OpenStreetMap vs Google Maps */}
          <div className="map-seg-pill" role="group" aria-label="Map engine">
            <button
              id="btn-engine-osm"
              className={`map-seg-btn ${mapEngine === 'osm' ? 'active' : ''}`}
              onClick={() => onChangeMapEngine('osm')}
            >
              {t.mapOsm}
            </button>
            <button
              id="btn-engine-google"
              className={`map-seg-btn ${mapEngine === 'google' ? 'active' : ''}`}
              onClick={() => onChangeMapEngine('google')}
            >
              {t.mapGoogle}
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
              ? 'Search place on map to inherit info…'
              : lang === 'ja'
                ? '地図上でスポット検索して追加…'
                : '在地图上搜索地点，点击继承信息加入行程…'
          }
          onPickPlace={(place) => onPickSearchedPlace(place, currentDayForAdd)}
        />

        <MapView
          stops={trip.stops}
          activeDay={activeDay}
          selectedStopId={selectedStopId}
          onSelectStop={onSelectStop}
          onPickCoordinate={(place) => onPickSearchedPlace(place, currentDayForAdd)}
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
              } ${TRAVEL_MODE_META[travelMode].color}`,
              display: 'inline-block',
            }}
          />
          <span className="tabular-nums" style={{ fontWeight: 500, color: 'var(--ink-primary)' }}>
            {routeLoading
              ? t.routingLoading
              : routeInfo
                ? `${TRAVEL_MODE_META[travelMode].label} · ${routeInfo.distanceKm} km · ${formatRouteDuration(routeInfo.durationMin)}${
                    routeInfo.isFallback ? ' (~)' : ''
                  }`
                : `${TRAVEL_MODE_META[travelMode].label}`}
          </span>
          {trip.stops.length >= 2 && (
            <a
              href={buildGoogleMapsDirectionsUrl(
                activeDay === 'all'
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
