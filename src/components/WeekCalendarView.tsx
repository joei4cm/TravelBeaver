import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import type { TravelStop, Trip } from '../types/travel'
import {
  addDays,
  CATEGORY_META,
  diffDays,
  getDayColor,
  getStartOfWeek,
  getWeekdayLabel,
  minutesToHHMM,
  parseTimeToMinutes,
} from '../utils/format'

interface WeekCalendarViewProps {
  trip: Trip
  onEditStop: (stop: TravelStop) => void
  onAddStop: (dayIndex: number) => void
  onMoveStop: (stopId: string, newDayIndex: number, newStartTime: string) => void
}

const START_HOUR = 7
const END_HOUR = 23
const HOUR_HEIGHT = 56
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i)

const CATEGORY_BG: Record<string, string> = {
  sight: '#FAEBE7',
  food: '#FAF0E2',
  stay: '#E7F0EC',
  transit: '#E7EEF2',
  shop: '#F3E7EB',
  nature: '#E8F0EA',
}

export function WeekCalendarView({
  trip,
  onEditStop,
  onAddStop,
  onMoveStop,
}: WeekCalendarViewProps) {
  const [weekStart, setWeekStart] = useState(() => getStartOfWeek(trip.startDate))
  const [dragStopId, setDragStopId] = useState<string | null>(null)
  const [dropCell, setDropCell] = useState<string | null>(null)

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  return (
    <div className="calendar-shell view-enter">
      <div className="calendar-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h2 className="calendar-title">
            周历时间轴 · {weekStart} 至 {days[6]}
          </h2>
          <span className="badge status-planned">拖拽卡片可跨天 / 跨时段调整</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setWeekStart(getStartOfWeek(trip.startDate))}
          >
            回到行程周
          </button>
          <button
            className="icon-btn"
            onClick={() => setWeekStart((w) => addDays(w, -7))}
            aria-label="上一周"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            className="icon-btn"
            onClick={() => setWeekStart((w) => addDays(w, 7))}
            aria-label="下一周"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div className="week-scroll">
        {/* Header row */}
        <div className="week-grid">
          <div className="week-head-cell corner">时间</div>
          {days.map((dateStr) => {
            const tripDayIdx = diffDays(trip.startDate, dateStr)
            const inTrip = tripDayIdx >= 0 && tripDayIdx < trip.days
            const [, , dayNum] = dateStr.split('-')
            return (
              <div
                key={dateStr}
                className={`week-head-cell ${inTrip ? 'in-trip' : ''}`}
              >
                <div className="week-head-dow">{getWeekdayLabel(dateStr)}</div>
                <div className="week-head-num tabular-nums">{Number(dayNum)}</div>
                {inTrip ? (
                  <span
                    className="week-head-tag"
                    style={{ background: getDayColor(tripDayIdx) }}
                  >
                    Day {tripDayIdx + 1}
                  </span>
                ) : (
                  <span style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>—</span>
                )}
              </div>
            )
          })}
        </div>

        {/* Time grid body */}
        <div className="week-body-wrap">
          <div className="week-time-col">
            {HOURS.map((h) => (
              <div key={h} className="week-time-slot">
                {String(h).padStart(2, '0')}:00
              </div>
            ))}
          </div>

          {days.map((dateStr) => {
            const tripDayIdx = diffDays(trip.startDate, dateStr)
            const inTrip = tripDayIdx >= 0 && tripDayIdx < trip.days
            const dayStops = inTrip
              ? trip.stops.filter((s) => s.dayIndex === tripDayIdx)
              : []

            return (
              <div
                key={dateStr}
                className={`week-day-col ${inTrip ? 'in-trip' : ''}`}
              >
                {HOURS.map((h) => {
                  const cellKey = `${dateStr}-${h}`
                  return (
                    <div
                      key={cellKey}
                      className={`week-hour-cell ${dropCell === cellKey ? 'drop-target' : ''}`}
                      onDragOver={(e) => {
                        if (!inTrip) return
                        e.preventDefault()
                        setDropCell(cellKey)
                      }}
                      onDragLeave={() => setDropCell(null)}
                      onDrop={(e) => {
                        e.preventDefault()
                        if (inTrip && dragStopId) {
                          onMoveStop(dragStopId, tripDayIdx, minutesToHHMM(h * 60))
                        }
                        setDragStopId(null)
                        setDropCell(null)
                      }}
                      onDoubleClick={() => inTrip && onAddStop(tripDayIdx)}
                    />
                  )
                })}

                {inTrip && dayStops.length === 0 && (
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{
                      position: 'absolute',
                      top: 24,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      fontSize: 11,
                      color: 'var(--ink-muted)',
                    }}
                    onClick={() => onAddStop(tripDayIdx)}
                  >
                    <Plus size={12} /> 添加安排
                  </button>
                )}

                {dayStops.map((stop) => {
                  const startMin = parseTimeToMinutes(stop.startTime)
                  const topPx = ((startMin - START_HOUR * 60) / 60) * HOUR_HEIGHT
                  const heightPx = Math.max(
                    38,
                    (stop.durationMinutes / 60) * HOUR_HEIGHT,
                  )
                  const cat = CATEGORY_META[stop.category]

                  return (
                    <div
                      key={stop.id}
                      className={`week-event ${stop.status === 'done' ? 'done' : ''}`}
                      style={{
                        top: Math.max(2, topPx),
                        height: heightPx,
                        background: CATEGORY_BG[stop.category] || '#f6f2ea',
                        borderLeft: `3px solid ${cat.color}`,
                        color: 'var(--ink-primary)',
                      }}
                      draggable
                      onDragStart={() => setDragStopId(stop.id)}
                      onDragEnd={() => {
                        setDragStopId(null)
                        setDropCell(null)
                      }}
                      onClick={() => onEditStop(stop)}
                      title={`${stop.startTime} ${stop.title}`}
                    >
                      <div className="week-event-time">
                        {stop.startTime} · {cat.label}
                      </div>
                      <div className="week-event-title">{stop.title}</div>
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
