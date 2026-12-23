import type { RouteResult, TravelMode, TravelStop } from '../types/travel'
import { haversineKm } from './format'

export interface TravelModeMeta {
  label: string
  osrmProfile: 'driving' | 'foot' | 'bike'
  color: string
  dashArray?: string
  weight: number
  opacity: number
  avgSpeedKmh: number
  googleMode: string
  description: string
}

export const TRAVEL_MODE_META: Record<TravelMode, TravelModeMeta> = {
  driving: {
    label: '自驾',
    osrmProfile: 'driving',
    color: '#D97843',
    weight: 4.5,
    opacity: 0.9,
    avgSpeedKmh: 38,
    googleMode: 'driving',
    description: '优先机动车主干道路线',
  },
  walking: {
    label: '步行',
    osrmProfile: 'foot',
    color: '#2D5A4A',
    dashArray: '3 8',
    weight: 4,
    opacity: 0.92,
    avgSpeedKmh: 4.5,
    googleMode: 'walking',
    description: '步道与小巷步行路线',
  },
  cycling: {
    label: '骑行',
    osrmProfile: 'bike',
    color: '#B87D3B',
    dashArray: '11 7',
    weight: 4,
    opacity: 0.92,
    avgSpeedKmh: 15,
    googleMode: 'bicycling',
    description: '单车友好缓坡路线',
  },
  transit: {
    label: '公交/轨道',
    osrmProfile: 'driving',
    color: '#3A5F78',
    dashArray: '14 5 3 5',
    weight: 4.5,
    opacity: 0.88,
    avgSpeedKmh: 24,
    googleMode: 'transit',
    description: '轨道交通与巴士走廊估算',
  },
}

const routeCache = new Map<string, RouteResult>()

function buildFallbackRoute(stops: TravelStop[], mode: TravelMode): RouteResult {
  const meta = TRAVEL_MODE_META[mode]
  const coords: [number, number][] = stops.map((s) => [s.lat, s.lng])
  let totalKm = 0
  const legs = []
  for (let i = 1; i < stops.length; i++) {
    const km = haversineKm(stops[i - 1].lat, stops[i - 1].lng, stops[i].lat, stops[i].lng) * 1.24
    totalKm += km
    legs.push({
      fromTitle: stops[i - 1].title,
      toTitle: stops[i].title,
      distanceKm: Math.round(km * 10) / 10,
      durationMin: Math.max(2, Math.round((km / meta.avgSpeedKmh) * 60)),
    })
  }
  return {
    coordinates: coords,
    distanceKm: Math.round(totalKm * 10) / 10,
    durationMin: legs.reduce((a, l) => a + l.durationMin, 0),
    legs,
    isFallback: true,
    mode,
  }
}

/**
 * Fetches real road-following geometry from OSRM public routing server.
 * Automatically caches responses per (mode + stop coordinates) so mode switching is instant.
 */
export async function fetchRoadRoute(
  stops: TravelStop[],
  mode: TravelMode,
): Promise<RouteResult> {
  if (stops.length < 2) {
    return {
      coordinates: stops.map((s) => [s.lat, s.lng]),
      distanceKm: 0,
      durationMin: 0,
      legs: [],
      isFallback: false,
      mode,
    }
  }

  const key = `${mode}|${stops.map((s) => `${s.lat.toFixed(4)},${s.lng.toFixed(4)}`).join(';')}`
  const cached = routeCache.get(key)
  if (cached) return cached

  const meta = TRAVEL_MODE_META[mode]
  const coordParam = stops.map((s) => `${s.lng},${s.lat}`).join(';')
  const url = `https://router.project-osrm.org/route/v1/${meta.osrmProfile}/${coordParam}?overview=full&geometries=geojson`

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6500)
    const res = await fetch(url, { signal: controller.signal })
    clearTimeout(timer)
    if (!res.ok) throw new Error('OSRM routing unavailable')
    const data = await res.json()
    const route = data?.routes?.[0]
    if (!route?.geometry?.coordinates?.length) throw new Error('Empty OSRM route')

    const coordinates: [number, number][] = route.geometry.coordinates.map(
      ([lng, lat]: [number, number]) => [lat, lng],
    )
    const distanceKm = Math.round((route.distance / 1000) * 10) / 10

    // Adjust transit ETA realistically since OSRM uses road network
    const rawDurationMin = Math.round(route.duration / 60)
    const durationMin =
      mode === 'transit'
        ? Math.max(5, Math.round(rawDurationMin * 1.35 + (stops.length - 1) * 4))
        : mode === 'walking'
          ? Math.max(3, Math.round((distanceKm / 4.5) * 60))
          : mode === 'cycling'
            ? Math.max(3, Math.round((distanceKm / 14.5) * 60))
            : Math.max(2, rawDurationMin)

    const legs = (route.legs || []).map((leg: { distance: number; duration: number }, idx: number) => {
      const km = Math.round((leg.distance / 1000) * 10) / 10
      const dur =
        mode === 'transit'
          ? Math.max(5, Math.round((leg.duration / 60) * 1.35 + 4))
          : mode === 'walking'
            ? Math.max(2, Math.round((km / 4.5) * 60))
            : mode === 'cycling'
              ? Math.max(2, Math.round((km / 14.5) * 60))
              : Math.max(2, Math.round(leg.duration / 60))
      return {
        fromTitle: stops[idx]?.title || `站 ${idx + 1}`,
        toTitle: stops[idx + 1]?.title || `站 ${idx + 2}`,
        distanceKm: km,
        durationMin: dur,
      }
    })

    const result: RouteResult = {
      coordinates,
      distanceKm,
      durationMin,
      legs,
      isFallback: false,
      mode,
    }
    routeCache.set(key, result)
    return result
  } catch {
    return buildFallbackRoute(stops, mode)
  }
}

export function buildGoogleMapsDirectionsUrl(
  stops: TravelStop[],
  mode: TravelMode,
): string {
  if (stops.length === 0) return 'https://www.google.com/maps'
  if (stops.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${stops[0].lat},${stops[0].lng}`
  }
  const origin = `${stops[0].lat},${stops[0].lng}`
  const dest = `${stops[stops.length - 1].lat},${stops[stops.length - 1].lng}`
  const waypoints = stops
    .slice(1, -1)
    .slice(0, 8)
    .map((s) => `${s.lat},${s.lng}`)
    .join('|')
  const travelmode = TRAVEL_MODE_META[mode].googleMode
  const wpParam = waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ''
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    origin,
  )}&destination=${encodeURIComponent(dest)}${wpParam}&travelmode=${travelmode}`
}

export function formatRouteDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} 分钟`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h} 小时 ${m} 分` : `${h} 小时`
}

export function computeBearingDeg(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const toRad = Math.PI / 180
  const toDeg = 180 / Math.PI
  const dLng = (toLng - fromLng) * toRad
  const y = Math.sin(dLng) * Math.cos(toLat * toRad)
  const x =
    Math.cos(fromLat * toRad) * Math.sin(toLat * toRad) -
    Math.sin(fromLat * toRad) * Math.cos(toLat * toRad) * Math.cos(dLng)
  return (Math.atan2(y, x) * toDeg + 360) % 360
}

/**
 * Snap a map coordinate onto the nearest real drivable road centerline using
 * OSRM's public nearest service so Street View opens outdoors on the road
 * instead of jumping to an indoor user photo sphere inside a nearby building.
 */
export async function snapToNearestRoad(
  lat: number,
  lng: number,
  maxDistanceMeters = 200,
): Promise<{ lat: number; lng: number; roadName?: string } | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 2500)
  try {
    const url = `https://router.project-osrm.org/nearest/v1/driving/${lng},${lat}?number=1`
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) return null
    const data = await res.json()
    const wp = data?.waypoints?.[0]
    if (!wp || !Array.isArray(wp.location)) return null
    const [roadLng, roadLat] = wp.location as [number, number]
    const dist = typeof wp.distance === 'number' ? wp.distance : haversineKm(lat, lng, roadLat, roadLng) * 1000
    if (dist > maxDistanceMeters) return null
    return {
      lat: roadLat,
      lng: roadLng,
      roadName: wp.name || undefined,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

