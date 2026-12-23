import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Trip } from '../types/travel'
import { diffDays, getDayColor } from '../utils/format'

interface MonthCalendarViewProps {
  trip: Trip
  onJumpToDay: (dayIndex: number) => void
}

import { getDayStays, isSightStop } from '../utils/stayTransit'

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

function formatYMD(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function MonthCalendarView({ trip, onJumpToDay }: MonthCalendarViewProps) {
  const [initY, initM] = trip.startDate.split('-').map(Number)
  const [year, setYear] = useState(initY)
  const [month, setMonth] = useState(initM - 1) // 0-based

  const firstDay = new Date(year, month, 1)
  const startDow = firstDay.getDay()
  const offset = startDow === 0 ? 6 : startDow - 1 // Monday-first
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const totalCells = Math.ceil((offset + daysInMonth) / 7) * 7

  const cells = Array.from({ length: totalCells }, (_, idx) => {
    const dt = new Date(year, month, idx - offset + 1)
    return {
      dateStr: formatYMD(dt.getFullYear(), dt.getMonth(), dt.getDate()),
      dayNum: dt.getDate(),
      isCurrentMonth: dt.getMonth() === month,
    }
  })

  function shiftMonth(delta: number) {
    const next = new Date(year, month + delta, 1)
    setYear(next.getFullYear())
    setMonth(next.getMonth())
  }

  return (
    <div className="calendar-shell view-enter">
      <div className="calendar-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h2 className="calendar-title">
            {year} 年 {month + 1} 月
          </h2>
          <span className="badge status-planned">点击行程日期跳转当日详情</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setYear(initY)
              setMonth(initM - 1)
            }}
          >
            回到出发月
          </button>
          <button className="icon-btn" onClick={() => shiftMonth(-1)} aria-label="上个月">
            <ChevronLeft size={18} />
          </button>
          <button className="icon-btn" onClick={() => shiftMonth(1)} aria-label="下个月">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div className="month-weekdays">
        {WEEKDAYS.map((w) => (
          <div key={w} className="month-weekday">
            {w}
          </div>
        ))}
      </div>

      <div className="month-grid">
        {cells.map((cell) => {
          const dayIdx = diffDays(trip.startDate, cell.dateStr)
          const inTrip = dayIdx >= 0 && dayIdx < trip.days
          const stayInfo = inTrip ? getDayStays(trip.stops, dayIdx) : null
          const dayStay = stayInfo?.departureStay || null
          const eveStay =
            stayInfo?.eveningStay && stayInfo.eveningStay.id !== dayStay?.id
              ? stayInfo.eveningStay
              : null
          const stops = inTrip
            ? trip.stops
                .filter((s) => s.dayIndex === dayIdx && (isSightStop(s) || s.category === 'transit'))
                .sort((a, b) => a.order - b.order)
            : []
          const doneCount = stops.filter((s) => s.status === 'done').length

          return (
            <div
              key={cell.dateStr}
              className={`month-cell ${cell.isCurrentMonth ? '' : 'other-month'} ${
                inTrip ? 'in-trip' : ''
              }`}
              style={{ cursor: inTrip ? 'pointer' : 'default' }}
              onClick={() => inTrip && onJumpToDay(dayIdx)}
            >
              <div className="month-cell-head">
                <span className="month-day-num">{cell.dayNum}</span>
                {inTrip && (
                  <span
                    className="month-trip-pill"
                    style={{ background: getDayColor(dayIdx) }}
                  >
                    Day {dayIdx + 1}
                  </span>
                )}
              </div>

              {dayStay && (
                <div className="cal-stay-chip month" title={`${eveStay ? '退房' : '住宿'}：${dayStay.title}`}>
                  ⌂ {eveStay ? `退：${dayStay.title}` : dayStay.title}
                </div>
              )}
              {eveStay && (
                <div className="cal-stay-chip month" title={`入住：${eveStay.title}`}>
                  ⌂ 入：{eveStay.title}
                </div>
              )}

              {stops.slice(0, dayStay && eveStay ? 1 : dayStay ? 2 : 3).map((s) => (
                <div
                  key={s.id}
                  className="month-stop-chip"
                  style={{
                    borderLeft: `3px solid ${getDayColor(dayIdx)}`,
                    textDecoration: s.status === 'done' ? 'line-through' : 'none',
                    opacity: s.status === 'done' ? 0.65 : 1,
                  }}
                >
                  {s.startTime} {s.title}
                </div>
              ))}

              {stops.length > (dayStay ? 2 : 3) && (
                <div style={{ fontSize: 10.5, color: 'var(--ink-muted)', paddingLeft: 2 }}>
                  +{stops.length - (dayStay ? 2 : 3)} 处安排
                </div>
              )}

              {inTrip && stops.length > 0 && (
                <div style={{ marginTop: 'auto', fontSize: 10.5, color: 'var(--accent-pine)' }}>
                  已完成 {doneCount}/{stops.length}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
