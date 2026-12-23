import type { TravelStop } from '../types/travel'

export type TransitSubtype = NonNullable<TravelStop['transitType']>

export const TRANSIT_TYPE_META: Record<
  TransitSubtype,
  { label: string; short: string; emoji: string; color: string }
> = {
  flight: { label: '航班', short: '飞', emoji: '✈', color: '#2563EB' },
  train: { label: '铁路 / 高铁', short: '铁', emoji: '🚄', color: '#0F766E' },
  ferry: { label: '轮渡 / 游船', short: '船', emoji: '⛴', color: '#0284C7' },
  bus: { label: '长途巴士', short: '巴', emoji: '🚌', color: '#475569' },
  drive: { label: '城际自驾', short: '驾', emoji: '🚗', color: '#C2410C' },
  walk: { label: '步行', short: '步', emoji: '🚶', color: '#2D5A4A' },
  bike: { label: '骑行', short: '骑', emoji: '🚲', color: '#B87D3B' },
}

export function isStay(stop: TravelStop): boolean {
  return stop.category === 'stay' && stop.dayIndex >= 0
}

export function isLongTransit(stop: TravelStop): boolean {
  return stop.category === 'transit' && stop.dayIndex >= 0
}

export function isSightStop(stop: TravelStop): boolean {
  return stop.category !== 'stay' && stop.category !== 'transit'
}

export function getStayRange(stop: TravelStop): [number, number] {
  const start = stop.dayIndex
  const end =
    typeof stop.endDayIndex === 'number' && stop.endDayIndex >= start ? stop.endDayIndex : start
  return [start, end]
}

export function getStayNights(stop: TravelStop): number {
  const [start, end] = getStayRange(stop)
  return Math.max(0, end - start)
}

export function getTransitMeta(stop: TravelStop) {
  const type: TransitSubtype = stop.transitType || inferTransitSubtype(stop.title)
  return TRANSIT_TYPE_META[type] || TRANSIT_TYPE_META.train
}

function inferTransitSubtype(title: string): TransitSubtype {
  const t = title.toLowerCase()
  if (/航班|飞机|起飞|降落|机场|flight|nh\d|mu\d|ca\d|cz\d|jl\d|ana|jal/.test(t)) return 'flight'
  if (/轮渡|渡轮|船|ferry|cruise/.test(t)) return 'ferry'
  if (/巴士|大巴|bus/.test(t)) return 'bus'
  return 'train'
}

export function getTransitSpan(stop: TravelStop): [number, number] {
  const start = stop.dayIndex
  const end =
    typeof stop.endDayIndex === 'number' && stop.endDayIndex >= start ? stop.endDayIndex : start
  return [start, end]
}

export interface DayStayInfo {
  /** Hotel you wake up at / depart from in the morning */
  departureStay: TravelStop | null
  /** Hotel you return to sleep at tonight */
  eveningStay: TravelStop | null
  /** Hotels checking in on this day */
  checkInStays: TravelStop[]
  /** Hotels checking out on this day (checked in earlier) */
  checkOutStays: TravelStop[]
  /** All stays active on this day */
  activeStays: TravelStop[]
}

export function getDayStays(stops: TravelStop[], dayIndex: number): DayStayInfo {
  const stays = stops.filter(isStay).sort((a, b) => a.dayIndex - b.dayIndex)
  const activeStays: TravelStop[] = []
  const checkInStays: TravelStop[] = []
  const checkOutStays: TravelStop[] = []
  let sleptLastNight: TravelStop | null = null
  let sleepTonight: TravelStop | null = null

  for (const s of stays) {
    const [start, end] = getStayRange(s)
    if (dayIndex >= start && dayIndex <= end) {
      activeStays.push(s)
    }
    if (start === dayIndex) checkInStays.push(s)
    if (end === dayIndex && end > start) checkOutStays.push(s)
    if (start < dayIndex && end >= dayIndex) sleptLastNight = s
    if (start <= dayIndex && end > dayIndex) sleepTonight = s
  }

  return {
    departureStay: sleptLastNight || (checkInStays[0] ?? null),
    eveningStay: sleepTonight || (checkInStays[0] ?? null),
    checkInStays,
    checkOutStays,
    activeStays,
  }
}

export function getDayTransits(stops: TravelStop[], dayIndex: number): TravelStop[] {
  return stops
    .filter(isLongTransit)
    .filter((s) => {
      const [start, end] = getTransitSpan(s)
      return dayIndex >= start && dayIndex <= end
    })
    .sort((a, b) => (a.startTime || '00:00').localeCompare(b.startTime || '00:00'))
}
