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
import {
  getDayStays,
  getDayTransits,
  getStayNights,
  getStayRange,
  getTransitMeta,
  getTransitSpan,
  isStay,
} from '../utils/stayTransit'
import { MonthCalendarView } from './MonthCalendarView'

interface ScheduleViewProps {
  trip: Trip
  onEditStop: (stop: TravelStop) => void
  onAddStop: (dayIndex: number) => void
  onMoveStop: (stopId: string, newDayIndex: number, newStartTime: string) => void
  onJumpToItineraryDay: (dayIndex: number) => void
}

const START_HOUR = 6
const END_HOUR = 23
const HOUR_HEIGHT = 56
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i)

interface PositionedBlock {
  stop: TravelStop
  startMin: number
  endMin: number
  col: number
  totalCols: number
  labelSuffix?: string
}

/**
 * Expands stops (including cross-day transit!) onto a specific dayIndex
 * and computes side-by-side column positions so parallel events never hide each other.
 */
function layoutDayBlocks(stops: TravelStop[], targetDayIdx: number): PositionedBlock[] {
  const segments: { stop: TravelStop; startMin: number; endMin: number; labelSuffix?: string }[] = []

  for (const s of stops) {
    if (s.dayIndex < 0) continue
    if (isStay(s)) continue
    const endDay = s.endDayIndex !== undefined ? s.endDayIndex : s.dayIndex
    if (targetDayIdx < s.dayIndex || targetDayIdx > endDay) continue

    const rawStart = parseTimeToMinutes(s.startTime)
    const rawEnd = s.endTime ? parseTimeToMinutes(s.endTime) : rawStart + (s.durationMinutes || 60)

    if (endDay === s.dayIndex) {
      segments.push({
        stop: s,
        startMin: Math.max(START_HOUR * 60, rawStart),
        endMin: Math.max(Math.max(START_HOUR * 60, rawStart) + 35, rawEnd),
      })
    } else if (targetDayIdx === s.dayIndex) {
      segments.push({
        stop: s,
        startMin: Math.max(START_HOUR * 60, rawStart),
        endMin: (END_HOUR + 1) * 60,
        labelSuffix: ' (出发→次日)',
      })
    } else if (targetDayIdx === endDay) {
      segments.push({
        stop: s,
        startMin: START_HOUR * 60,
        endMin: Math.max(START_HOUR * 60 + 45, rawEnd),
        labelSuffix: ' (抵达)',
      })
    } else {
      segments.push({
        stop: s,
        startMin: START_HOUR * 60,
        endMin: (END_HOUR + 1) * 60,
        labelSuffix: ' (全程在途)',
      })
    }
  }

  segments.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin)

  // Greedy interval graph coloring for side-by-side parallel lanes
  const activeCols: number[] = [] // endMin of last item in each lane
  const placed: PositionedBlock[] = segments.map((seg) => {
    let col = activeCols.findIndex((endM) => endM <= seg.startMin)
    if (col === -1) {
      col = activeCols.length
      activeCols.push(seg.endMin)
    } else {
      activeCols[col] = seg.endMin
    }
    return { ...seg, col, totalCols: 1 }
  })

  // Compute max overlapping lane count per cluster
  for (let i = 0; i < placed.length; i++) {
    let maxCol = placed[i].col
    for (let j = 0; j < placed.length; j++) {
      if (i === j) continue
      const overlaps =
        placed[i].startMin < placed[j].endMin && placed[j].startMin < placed[i].endMin
      if (overlaps) maxCol = Math.max(maxCol, placed[j].col)
    }
    placed[i].totalCols = maxCol + 1
  }

  return placed
}

export function ScheduleView({
  trip,
  onEditStop,
  onAddStop,
  onMoveStop,
  onJumpToItineraryDay,
}: ScheduleViewProps) {
  const [subView, setSubView] = useState<'day' | 'week' | 'month'>('week')
  const [weekStart, setWeekStart] = useState(() => getStartOfWeek(trip.startDate))
  const [focusedDay, setFocusedDay] = useState(0)
  const [dragStopId, setDragStopId] = useState<string | null>(null)
  const [dropCell, setDropCell] = useState<string | null>(null)

  const draftStops = trip.stops.filter((s) => s.dayIndex < 0)
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const dayModeDate = addDays(trip.startDate, focusedDay)

  return (
    <div className="view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Unified sub-view switcher & Draft tray */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div className="import-tabs" style={{ width: 'auto', minWidth: 260 }}>
          {(
            [
              ['day', '天视图'],
              ['week', '周历视图'],
              ['month', '月历视图'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              id={`btn-schedule-${id}`}
              className={`import-tab ${subView === id ? 'active' : ''}`}
              onClick={() => setSubView(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
          支持同一时段并行安排多个地点，并自动跨天展示航班 / 夜车
        </span>
      </div>

      {/* Draft tray visible across Day & Week views so drafts can be dragged into timeline */}
      {subView !== 'month' && draftStops.length > 0 && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--radius-lg)',
            background: 'var(--bg-surface)',
            border: '1px dashed rgba(194,89,63,0.4)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span className="badge status-draft">待排期 Draft ({draftStops.length})</span>
          {draftStops.map((s) => (
            <button
              key={s.id}
              draggable
              onDragStart={() => setDragStopId(s.id)}
              onClick={() => onEditStop(s)}
              className={`badge ${CATEGORY_META[s.category].bgClass}`}
              style={{ cursor: 'grab', padding: '5px 10px', fontSize: 12 }}
              title="拖拽到下方日历时段，或点击编辑"
            >
              {s.title}
            </button>
          ))}
        </div>
      )}

      {subView === 'month' && (
        <MonthCalendarView trip={trip} onJumpToDay={onJumpToItineraryDay} />
      )}

      {subView === 'day' && (
        <div className="calendar-shell">
          <div className="calendar-toolbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h2 className="calendar-title">
                Day {focusedDay + 1} · {dayModeDate} ({getWeekdayLabel(dayModeDate)})
              </h2>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                className="icon-btn"
                disabled={focusedDay <= 0}
                onClick={() => setFocusedDay((d) => Math.max(0, d - 1))}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                className="icon-btn"
                disabled={focusedDay >= trip.days - 1}
                onClick={() => setFocusedDay((d) => Math.min(trip.days - 1, d + 1))}
              >
                <ChevronRight size={18} />
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => onAddStop(focusedDay)}>
                <Plus size={14} /> 添加安排
              </button>
            </div>
          </div>

          {(() => {
            const info = getDayStays(trip.stops, focusedDay)
            const dStay = info.departureStay
            const eStay = info.eveningStay && info.eveningStay.id !== dStay?.id ? info.eveningStay : null
            const dCross = getDayTransits(trip.stops, focusedDay).filter((t) => {
              const [s, e] = getTransitSpan(t)
              return e > s
            })
            if (!dStay && !eStay && dCross.length === 0) return null
            return (
              <div className="cal-allday-bar">
                {dStay && (
                  <button
                    type="button"
                    className="cal-stay-strip"
                    onClick={() => onEditStop(dStay)}
                  >
                    ⌂ {eStay ? '退房' : '住宿'}：{dStay.title}
                    {getStayNights(dStay) > 0
                      ? `（D${getStayRange(dStay)[0] + 1}–D${getStayRange(dStay)[1] + 1} · ${getStayNights(dStay)}晚）`
                      : ''}
                  </button>
                )}
                {eStay && (
                  <button
                    type="button"
                    className="cal-stay-strip"
                    onClick={() => onEditStop(eStay)}
                  >
                    ⌂ 入住：{eStay.title}
                    {getStayNights(eStay) > 0
                      ? `（D${getStayRange(eStay)[0] + 1}–D${getStayRange(eStay)[1] + 1} · ${getStayNights(eStay)}晚）`
                      : ''}
                  </button>
                )}
                {dCross.map((tr) => {
                  const tm = getTransitMeta(tr)
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      className="cal-transit-strip"
                      style={{ borderColor: tm.color, color: tm.color }}
                      onClick={() => onEditStop(tr)}
                    >
                      {tm.emoji} {tr.title}（{tr.startTime}→{tr.endTime || '次日'}）
                    </button>
                  )
                })}
              </div>
            )
          })()}

          <div className="week-body-wrap" style={{ gridTemplateColumns: '64px 1fr', minWidth: 0 }}>
            <div className="week-time-col">
              {HOURS.map((h) => (
                <div key={h} className="week-time-slot">
                  {String(h).padStart(2, '0')}:00
                </div>
              ))}
            </div>
            <div className="week-day-col in-trip">
              {HOURS.map((h) => {
                const cellKey = `day-${focusedDay}-${h}`
                return (
                  <div
                    key={cellKey}
                    className={`week-hour-cell ${dropCell === cellKey ? 'drop-target' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setDropCell(cellKey)
                    }}
                    onDragLeave={() => setDropCell(null)}
                    onDrop={(e) => {
                      e.preventDefault()
                      if (dragStopId) onMoveStop(dragStopId, focusedDay, minutesToHHMM(h * 60))
                      setDragStopId(null)
                      setDropCell(null)
                    }}
                  />
                )
              })}
              {layoutDayBlocks(trip.stops, focusedDay).map((blk) => {
                const topPx = ((blk.startMin - START_HOUR * 60) / 60) * HOUR_HEIGHT
                const heightPx = Math.max(38, ((blk.endMin - blk.startMin) / 60) * HOUR_HEIGHT)
                const widthPct = 100 / blk.totalCols
                const cat = CATEGORY_META[blk.stop.category]
                return (
                  <div
                    key={`${blk.stop.id}-${focusedDay}`}
                    className={`week-event ${blk.stop.status === 'done' ? 'done' : ''}`}
                    data-cat={blk.stop.category}
                    style={{
                      top: Math.max(2, topPx),
                      height: heightPx,
                      left: `calc(${blk.col * widthPct}% + 6px)`,
                      width: `calc(${widthPct}% - 12px)`,
                      right: 'auto',
                      borderLeft: `3.5px solid ${cat.color}`,
                    }}
                    draggable
                    onDragStart={() => setDragStopId(blk.stop.id)}
                    onClick={() => onEditStop(blk.stop)}
                  >
                    <div className="week-event-time">
                      {blk.stop.startTime}
                      {blk.stop.endTime ? `–${blk.stop.endTime}` : ''} · {cat.label}
                      {blk.labelSuffix || ''}
                    </div>
                    <div className="week-event-title">{blk.stop.title}</div>
                    {blk.stop.assignees && blk.stop.assignees.length > 0 && (
                      <div style={{ fontSize: 10.5, opacity: 0.78, marginTop: 2 }}>
                        负责人：{blk.stop.assignees.join('、')}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {subView === 'week' && (
        <div className="calendar-shell">
          <div className="calendar-toolbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <h2 className="calendar-title">
                周历时间轴 · {weekStart} 至 {days[6]}
              </h2>
              <span className="badge status-planned">拖拽可跨天 / 跨时段调整</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setWeekStart(getStartOfWeek(trip.startDate))}
              >
                回到行程周
              </button>
              <button className="icon-btn" onClick={() => setWeekStart((w) => addDays(w, -7))}>
                <ChevronLeft size={18} />
              </button>
              <button className="icon-btn" onClick={() => setWeekStart((w) => addDays(w, 7))}>
                <ChevronRight size={18} />
              </button>
            </div>
          </div>

          <div className="week-scroll">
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
                    style={{ cursor: inTrip ? 'pointer' : 'default' }}
                    onClick={() => {
                      if (inTrip) {
                        setFocusedDay(tripDayIdx)
                        setSubView('day')
                      }
                    }}
                  >
                    <div className="week-head-dow">{getWeekdayLabel(dateStr)}</div>
                    <div className="week-head-num tabular-nums">{Number(dayNum)}</div>
                    {inTrip ? (
                      <>
                        <span className="week-head-tag" style={{ background: getDayColor(tripDayIdx) }}>
                          Day {tripDayIdx + 1}
                        </span>
                        {(() => {
                          const info = getDayStays(trip.stops, tripDayIdx)
                          const wStay = info.departureStay
                          const wIn = info.eveningStay && info.eveningStay.id !== wStay?.id ? info.eveningStay : null
                          return (
                            <>
                              {wStay && (
                                <div
                                  className="cal-stay-chip"
                                  title={`${wIn ? '退房' : '住宿'}：${wStay.title}（点击编辑）`}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    onEditStop(wStay)
                                  }}
                                >
                                  ⌂ {wIn ? `退：${wStay.title}` : wStay.title}
                                </div>
                              )}
                              {wIn && (
                                <div
                                  className="cal-stay-chip"
                                  title={`入住：${wIn.title}（点击编辑）`}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    onEditStop(wIn)
                                  }}
                                >
                                  ⌂ 入：{wIn.title}
                                </div>
                              )}
                            </>
                          )
                        })()}
                      </>
                    ) : (
                      <span style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>—</span>
                    )}
                  </div>
                )
              })}
            </div>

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
                const blocks = inTrip ? layoutDayBlocks(trip.stops, tripDayIdx) : []

                return (
                  <div key={dateStr} className={`week-day-col ${inTrip ? 'in-trip' : ''}`}>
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
                        />
                      )
                    })}

                    {blocks.map((blk) => {
                      const topPx = ((blk.startMin - START_HOUR * 60) / 60) * HOUR_HEIGHT
                      const heightPx = Math.max(36, ((blk.endMin - blk.startMin) / 60) * HOUR_HEIGHT)
                      const widthPct = 100 / blk.totalCols
                      const cat = CATEGORY_META[blk.stop.category]

                      return (
                        <div
                          key={`${blk.stop.id}-${tripDayIdx}`}
                          className={`week-event ${blk.stop.status === 'done' ? 'done' : ''}`}
                          data-cat={blk.stop.category}
                          style={{
                            top: Math.max(2, topPx),
                            height: heightPx,
                            left: `calc(${blk.col * widthPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            right: 'auto',
                            borderLeft: `3px solid ${cat.color}`,
                          }}
                          draggable
                          onDragStart={() => setDragStopId(blk.stop.id)}
                          onClick={() => onEditStop(blk.stop)}
                        >
                          <div className="week-event-time">
                            {blk.stop.startTime}
                            {blk.labelSuffix || ''}
                          </div>
                          <div className="week-event-title">{blk.stop.title}</div>
                          {blk.stop.assignees && blk.stop.assignees.length > 0 && (
                            <div style={{ fontSize: 10, opacity: 0.72, marginTop: 1 }}>
                              {blk.stop.assignees.join('·')}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
