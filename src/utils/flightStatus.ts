import type { FlightAlertStatus, FlightInfo } from '../types/travel'
import { getStoredToken } from './cloudApi'

const API_BASE = (import.meta.env.VITE_API_BASE_URL?.trim() || '').replace(/\/+$/, '')

export interface FlightLookupResult {
  configured: boolean
  found?: boolean
  flightNumber: string
  flight?: FlightInfo
  message?: string
  error?: string
  trackers: {
    flightradar24: string
    flightaware: string
    google: string
  }
}

export function extractFlightCode(text: string): string {
  const m = text.toUpperCase().match(/\b([A-Z0-9]{2}\s?\d{2,4}[A-Z]?)\b/)
  return m ? m[1].replace(/\s+/g, '') : ''
}

export function buildFlightTrackerUrls(code: string) {
  const clean = code.trim().toUpperCase().replace(/\s+/g, '')
  return {
    flightradar24: `https://www.flightradar24.com/data/flights/${clean.toLowerCase()}`,
    flightaware: `https://www.flightaware.com/live/flight/${clean}`,
    google: `https://www.google.com/search?q=${encodeURIComponent(`${clean} flight status`)}`,
  }
}

export async function fetchLiveFlightStatus(
  code: string,
  date?: string,
): Promise<FlightLookupResult> {
  const clean = code.trim().toUpperCase().replace(/\s+/g, '')
  const trackers = buildFlightTrackerUrls(clean)
  const token = getStoredToken()

  if (!API_BASE || !token) {
    return {
      configured: false,
      flightNumber: clean,
      message: '请先登录云端账号后查询实时航班状态',
      trackers,
    }
  }

  const params = new URLSearchParams({ code: clean })
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) params.set('date', date)

  const res = await fetch(`${API_BASE}/api/flight/status?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return {
      configured: true,
      found: false,
      flightNumber: clean,
      error: data?.error || `查询航班失败 (${res.status})`,
      trackers: data?.trackers || trackers,
    }
  }
  return {
    configured: Boolean(data?.configured),
    found: Boolean(data?.found),
    flightNumber: data?.flightNumber || clean,
    flight: data?.flight,
    message: data?.message,
    error: data?.error,
    trackers: data?.trackers || trackers,
  }
}

export function isFlightAbnormal(flight?: FlightInfo): boolean {
  if (!flight) return false
  return (
    flight.status === 'delayed' ||
    flight.status === 'cancelled' ||
    flight.status === 'diverted' ||
    (flight.delayMinutes ?? 0) >= 15
  )
}

export function getFlightAlertMeta(flight?: FlightInfo): {
  label: string
  severity: 'ok' | 'warn' | 'danger' | 'neutral'
  bg: string
  color: string
  border: string
} {
  if (!flight) {
    return {
      label: '未查询',
      severity: 'neutral',
      bg: 'rgba(100,116,139,0.12)',
      color: 'var(--ink-secondary)',
      border: 'rgba(100,116,139,0.24)',
    }
  }
  const delay = flight.delayMinutes || 0
  if (flight.status === 'cancelled') {
    return {
      label: '已取消',
      severity: 'danger',
      bg: 'rgba(220,38,38,0.15)',
      color: '#dc2626',
      border: 'rgba(220,38,38,0.4)',
    }
  }
  if (flight.status === 'diverted') {
    return {
      label: '已备降',
      severity: 'danger',
      bg: 'rgba(220,38,38,0.15)',
      color: '#dc2626',
      border: 'rgba(220,38,38,0.4)',
    }
  }
  if (flight.status === 'delayed' || delay >= 15) {
    return {
      label: delay > 0 ? `延误 +${delay}分` : '延误预警',
      severity: 'warn',
      bg: 'rgba(217,119,6,0.16)',
      color: '#d97706',
      border: 'rgba(217,119,6,0.4)',
    }
  }
  if (flight.status === 'active') {
    return {
      label: '飞行中',
      severity: 'ok',
      bg: 'rgba(37,99,235,0.14)',
      color: '#2563eb',
      border: 'rgba(37,99,235,0.34)',
    }
  }
  if (flight.status === 'landed') {
    return {
      label: '已降落',
      severity: 'ok',
      bg: 'rgba(16,185,129,0.14)',
      color: '#059669',
      border: 'rgba(16,185,129,0.34)',
    }
  }
  if (flight.status === 'scheduled') {
    return {
      label: '计划准点',
      severity: 'ok',
      bg: 'rgba(16,185,129,0.12)',
      color: '#059669',
      border: 'rgba(16,185,129,0.28)',
    }
  }
  return {
    label: '待更新',
    severity: 'neutral',
    bg: 'rgba(100,116,139,0.12)',
    color: 'var(--ink-secondary)',
    border: 'rgba(100,116,139,0.24)',
  }
}

export const FLIGHT_STATUS_OPTIONS: { value: FlightAlertStatus; label: string }[] = [
  { value: 'scheduled', label: '计划准点' },
  { value: 'active', label: '飞行中' },
  { value: 'landed', label: '已降落' },
  { value: 'delayed', label: '延误预警' },
  { value: 'cancelled', label: '已取消' },
  { value: 'diverted', label: '已备降' },
]

export function formatFlightTimeHHMM(raw?: string): string | null {
  if (!raw) return null
  const m = raw.match(/(\d{2}:\d{2})/)
  return m ? m[1] : null
}
