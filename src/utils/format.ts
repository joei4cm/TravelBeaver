import type { PlaceCategory, StopStatus, TravelStop, Trip } from '../types/travel'

export const DAY_COLORS = [
  '#0F6B66', // coastal teal
  '#D97843', // sunset coral
  '#3B6284', // fjord blue
  '#8B5B8C', // dusk plum
  '#2E7D5B', // pine emerald
  '#B57B2E', // warm ochre
  '#566370', // slate stone
]

export function getDayColor(dayIndex: number): string {
  return DAY_COLORS[Math.abs(dayIndex) % DAY_COLORS.length]
}

export const CATEGORY_META: Record<
  PlaceCategory,
  { label: string; color: string; bgClass: string }
> = {
  sight: { label: '景点', color: '#D97843', bgClass: 'cat-sight' },
  museum: { label: '博物馆', color: '#7A5B8C', bgClass: 'cat-museum' },
  food: { label: '餐馆', color: '#C4623D', bgClass: 'cat-food' },
  cafe: { label: '咖啡茶室', color: '#8C623E', bgClass: 'cat-cafe' },
  stay: { label: '住宿', color: '#0F6B66', bgClass: 'cat-stay' },
  transit: { label: '交通', color: '#3B6284', bgClass: 'cat-transit' },
  shop: { label: '商场购物', color: '#9A5268', bgClass: 'cat-shop' },
  nature: { label: '自然公园', color: '#2E7D5B', bgClass: 'cat-nature' },
}

export const STATUS_META: Record<
  StopStatus,
  { label: string; badgeClass: string }
> = {
  draft: { label: '想去清单', badgeClass: 'status-draft' },
  planned: { label: '待出发', badgeClass: 'status-planned' },
  active: { label: '进行中', badgeClass: 'status-active' },
  done: { label: '已完成', badgeClass: 'status-done' },
  skipped: { label: '已跳过', badgeClass: 'status-skipped' },
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d + days)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

export function diffDays(startStr: string, targetStr: string): number {
  const [y1, m1, d1] = startStr.split('-').map(Number)
  const [y2, m2, d2] = targetStr.split('-').map(Number)
  const a = new Date(y1, m1 - 1, d1)
  const b = new Date(y2, m2 - 1, d2)
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24))
}

export function formatShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split('-').map(Number)
  return `${m}/${d}`
}

export function formatChineseDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  return `${y}年${m}月${d}日`
}

const WEEKDAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function getWeekdayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  return WEEKDAYS_CN[new Date(y, m - 1, d).getDay()]
}

export function getStartOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const dow = dt.getDay()
  const diff = dow === 0 ? -6 : 1 - dow // Monday start
  dt.setDate(dt.getDate() + diff)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate(),
  ).padStart(2, '0')}`
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} 分钟`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h}h ${m}m` : `${h} 小时`
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '09:00').split(':').map(Number)
  return (isNaN(h) ? 9 : h) * 60 + (isNaN(m) ? 0 : m)
}

export function minutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 55, Math.round(totalMinutes)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function formatCurrency(amount: number, currency = 'JPY'): string {
  const symbolMap: Record<string, string> = {
    JPY: '¥',
    CNY: '¥',
    USD: '$',
    EUR: '€',
    GBP: '£',
    TWD: 'NT$',
  }
  const sym = symbolMap[currency] || `${currency} `
  return `${sym}${Math.round(amount).toLocaleString('en-US')}`
}

export function computeTripStats(trip: Trip) {
  const totalStops = trip.stops.length
  const doneStops = trip.stops.filter((s) => s.status === 'done').length
  const totalBudget = trip.stops.reduce((sum, s) => sum + (s.cost || 0), 0)

  let totalKm = 0
  for (let d = 0; d < trip.days; d++) {
    const dayStops = trip.stops
      .filter((s) => s.dayIndex === d)
      .sort((a, b) => a.order - b.order)
    for (let i = 1; i < dayStops.length; i++) {
      totalKm += haversineKm(
        dayStops[i - 1].lat,
        dayStops[i - 1].lng,
        dayStops[i].lat,
        dayStops[i].lng,
      )
    }
  }

  return {
    totalStops,
    doneStops,
    progressPct: totalStops ? Math.round((doneStops / totalStops) * 100) : 0,
    totalBudget,
    totalKm: Math.round(totalKm * 10) / 10,
  }
}

export function generateTripMarkdown(trip: Trip): string {
  const stats = computeTripStats(trip)
  const lines: string[] = [
    `# ${trip.title}`,
    `> ${trip.subtitle}`,
    '',
    `- **目的地**：${trip.region}`,
    `- **日期**：${trip.startDate} 起（共 ${trip.days} 天）`,
    `- **地点数**：${stats.totalStops} 处（已完成 ${stats.doneStops}）`,
    `- **预计里程**：${stats.totalKm} km`,
    `- **预估预算**：${formatCurrency(stats.totalBudget, trip.currency)}`,
    '',
  ]

  for (let d = 0; d < trip.days; d++) {
    const dateStr = addDays(trip.startDate, d)
    const dayStops: TravelStop[] = trip.stops
      .filter((s) => s.dayIndex === d)
      .sort((a, b) => a.order - b.order)
    lines.push(`## Day ${d + 1} · ${dateStr} (${getWeekdayLabel(dateStr)})`)
    if (!dayStops.length) {
      lines.push('- *自由活动*')
    } else {
      dayStops.forEach((s, idx) => {
        const mark = s.status === 'done' ? '[x]' : '[ ]'
        lines.push(
          `- ${mark} **${s.startTime}** ${idx + 1}. ${s.title} (${CATEGORY_META[s.category].label}${
            s.cost ? ` · ${formatCurrency(s.cost, s.currency || trip.currency)}` : ''
          })`,
        )
        if (s.notes) lines.push(`  - ${s.notes}`)
      })
    }
    lines.push('')
  }
  lines.push('---', '由 **海狸旅行 TravelBeaver** 生成。')
  return lines.join('\n')
}
