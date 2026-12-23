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
  rail: {
    label: '轨道',
    osrmProfile: 'driving',
    color: '#3A5F78',
    dashArray: '14 5 3 5',
    weight: 4.5,
    opacity: 0.9,
    avgSpeedKmh: 34,
    googleMode: 'transit',
    description: '地铁、轻轨与城际铁路路线',
  },
  bus: {
    label: '公交',
    osrmProfile: 'driving',
    color: '#0F766E',
    dashArray: '8 6',
    weight: 4.2,
    opacity: 0.9,
    avgSpeedKmh: 18,
    googleMode: 'transit',
    description: '市内巴士与接驳公交路线',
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

    // Adjust rail/bus ETA realistically since OSRM uses road network
    const rawDurationMin = Math.round(route.duration / 60)
    const durationMin =
      mode === 'rail'
        ? Math.max(5, Math.round(rawDurationMin * 1.15 + (stops.length - 1) * 4))
        : mode === 'bus'
          ? Math.max(6, Math.round(rawDurationMin * 1.65 + (stops.length - 1) * 5))
          : mode === 'walking'
            ? Math.max(3, Math.round((distanceKm / 4.5) * 60))
            : mode === 'cycling'
              ? Math.max(3, Math.round((distanceKm / 14.5) * 60))
              : Math.max(2, rawDurationMin)

    const legs = (route.legs || []).map((leg: { distance: number; duration: number }, idx: number) => {
      const km = Math.round((leg.distance / 1000) * 10) / 10
      const dur =
        mode === 'rail'
          ? Math.max(5, Math.round((leg.duration / 60) * 1.15 + 4))
          : mode === 'bus'
            ? Math.max(6, Math.round((leg.duration / 60) * 1.65 + 5))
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

function formatStepDist(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return ''
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`
}

function formatOsrmManeuver(step: {
  name?: string
  maneuver?: { type?: string; modifier?: string }
  distance?: number
}): string {
  const type = step.maneuver?.type || ''
  const mod = step.maneuver?.modifier || ''
  const name = step.name?.trim()
  const road = name ? `「${name}」` : '前方道路'
  if (type === 'depart') return `从起点出发，沿${road}`
  if (type === 'arrive') return '抵达目的地'
  if (type === 'roundabout' || type === 'rotary') return `经环岛驶入${road}`
  if (type === 'merge') return `汇入${road}`
  if (type === 'fork') return mod.includes('left') ? `靠左进入${road}` : `靠右进入${road}`
  if (mod.includes('sharp left') || mod === 'left') return `左转进入${road}`
  if (mod.includes('sharp right') || mod === 'right') return `右转进入${road}`
  if (mod.includes('slight left')) return `靠左前方进入${road}`
  if (mod.includes('slight right')) return `靠右前方进入${road}`
  if (mod === 'uturn') return `掉头进入${road}`
  return name ? `沿${road}继续直行` : '继续直行'
}

function stripHtmlTags(s: string): string {
  return s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
}

/**
 * Fetches selectable route options + step-by-step instructions (including real
 * transit line names & transfer details via Google DirectionsService when
 * available, or OSRM turn-by-turn steps with alternatives as a reliable fallback).
 */
export async function fetchDetailedRouteOptions(
  waypoints: TravelStop[],
  mode: TravelMode,
): Promise<import('../types/travel').DetailedRouteOption[]> {
  if (waypoints.length < 2) return []

  // Try real Google Directions TRANSIT for exact rail/bus lines, headsign, stops & transfers
  if ((mode === 'rail' || mode === 'bus') && typeof window !== 'undefined') {
    let gm = (window as any).google?.maps
    if (!gm?.DirectionsService) {
      try {
        const { loadGoogleMapsJs } = await import('./googleMapsLoader')
        gm = await loadGoogleMapsJs()
      } catch {
        gm = null
      }
    }
    if (gm?.DirectionsService) {
      try {
        const origin = { lat: waypoints[0].lat, lng: waypoints[0].lng }
        const destination = {
          lat: waypoints[waypoints.length - 1].lat,
          lng: waypoints[waypoints.length - 1].lng,
        }
        const mid = waypoints.slice(1, -1).map((w) => ({
          location: { lat: w.lat, lng: w.lng },
          stopover: true,
        }))
        const transitModes =
          mode === 'rail'
            ? [
                gm.TransitMode?.SUBWAY || 'SUBWAY',
                gm.TransitMode?.TRAIN || 'TRAIN',
                gm.TransitMode?.RAIL || 'RAIL',
                gm.TransitMode?.TRAM || 'TRAM',
              ]
            : [gm.TransitMode?.BUS || 'BUS']

        const svc = new gm.DirectionsService()
        const resp: any = await new Promise((resolve, reject) => {
          svc.route(
            {
              origin,
              destination,
              waypoints: mid.length > 0 && mid.length <= 8 ? mid : undefined,
              travelMode: gm.TravelMode?.TRANSIT || 'TRANSIT',
              transitOptions: { modes: transitModes },
              provideRouteAlternatives: mid.length === 0,
            },
            (res: any, status: string) => {
              if (status === 'OK' && res?.routes?.length) resolve(res)
              else reject(new Error(status))
            },
          )
        })
        return (resp.routes as any[]).slice(0, 3).map((r, rIdx) => {
          let totalM = 0
          let totalSec = 0
          const steps: import('../types/travel').RouteStep[] = []
          const lineNames: string[] = []
          for (const leg of r.legs || []) {
            totalM += leg.distance?.value || 0
            totalSec += leg.duration?.value || 0
            for (const st of leg.steps || []) {
              const isTransit = st.travel_mode === 'TRANSIT' && st.transit
              if (isTransit) {
                const line = st.transit.line || {}
                const ln = line.short_name || line.name || (mode === 'rail' ? '轨道交通' : '公交')
                const vehicleName = line.vehicle?.name || (mode === 'rail' ? '轨道' : '巴士')
                const vType = String(line.vehicle?.type || '').toUpperCase()
                const stepMode = /BUS|TROLLEY/.test(vType) ? 'bus' : 'rail'
                lineNames.push(ln)
                steps.push({
                  instruction: stripHtmlTags(st.instructions || `乘坐 ${ln}`),
                  distanceText: st.distance?.text || formatStepDist(st.distance?.value || 0),
                  durationText: st.duration?.text || '',
                  mode: stepMode,
                  lineName: ln,
                  lineColor: line.color || (stepMode === 'bus' ? '#0F766E' : '#3A5F78'),
                  vehicleName,
                  headsign: st.transit.headsign || undefined,
                  numStops: st.transit.num_stops || undefined,
                  departureStop: st.transit.departure_stop?.name || undefined,
                  arrivalStop: st.transit.arrival_stop?.name || undefined,
                  departureTime: st.transit.departure_time?.text || undefined,
                  arrivalTime: st.transit.arrival_time?.text || undefined,
                })
              } else {
                steps.push({
                  instruction: stripHtmlTags(st.instructions || '步行换乘'),
                  distanceText: st.distance?.text || formatStepDist(st.distance?.value || 0),
                  durationText: st.duration?.text || '',
                  mode: 'walk',
                })
              }
            }
          }
          return {
            id: `g-${mode}-${rIdx}`,
            label: `方案 ${rIdx + 1}`,
            summary:
              lineNames.length > 0
                ? lineNames.join(' → ')
                : r.summary || (mode === 'rail' ? '步行 / 轨道' : '步行 / 公交'),
            distanceKm: Math.round((totalM / 1000) * 10) / 10,
            durationMin: Math.max(1, Math.round(totalSec / 60)),
            source: 'google_transit' as const,
            steps,
          }
        })
      } catch {
        // Fall through cleanly to OSRM steps below
      }
    }
  }

  // OSRM detailed steps + alternatives
  const meta = TRAVEL_MODE_META[mode]
  const coordParam = waypoints.map((s) => `${s.lng},${s.lat}`).join(';')
  const allowAlt = waypoints.length === 2 ? 'true' : 'false'
  const url = `https://router.project-osrm.org/route/v1/${meta.osrmProfile}/${coordParam}?overview=false&steps=true&alternatives=${allowAlt}`

  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 5500)
    const res = await fetch(url, { signal: ctrl.signal })
    clearTimeout(timer)
    if (!res.ok) throw new Error('osrm error')
    const data = await res.json()
    const routes = (data?.routes || []).slice(0, 3)
    if (!routes.length) throw new Error('empty routes')

    return routes.map((r: any, rIdx: number) => {
      const km = Math.round((r.distance / 1000) * 10) / 10
      const rawMin = Math.round(r.duration / 60)
      const durMin =
        mode === 'rail'
          ? Math.max(5, Math.round(rawMin * 1.15 + (waypoints.length - 1) * 4))
          : mode === 'bus'
            ? Math.max(6, Math.round(rawMin * 1.65 + (waypoints.length - 1) * 5))
            : mode === 'walking'
              ? Math.max(2, Math.round((km / 4.5) * 60))
              : mode === 'cycling'
                ? Math.max(2, Math.round((km / 14.5) * 60))
                : Math.max(2, rawMin)

      const stepMode: import('../types/travel').RouteStep['mode'] =
        mode === 'walking'
          ? 'walk'
          : mode === 'cycling'
            ? 'cycle'
            : mode === 'rail'
              ? 'rail'
              : mode === 'bus'
                ? 'bus'
                : 'drive'

      const steps: import('../types/travel').RouteStep[] = []
      ;(r.legs || []).forEach((leg: any, legIdx: number) => {
        if ((r.legs || []).length > 1) {
          steps.push({
            instruction: `第 ${legIdx + 1} 段：${waypoints[legIdx]?.title || ''} → ${waypoints[legIdx + 1]?.title || ''}`,
            distanceText: formatStepDist(leg.distance || 0),
            durationText: formatRouteDuration(Math.max(1, Math.round((leg.duration || 0) / 60))),
            mode: stepMode,
          })
        }
        const legSteps = (leg.steps || []) as any[]
        for (const st of legSteps.slice(0, 12)) {
          if (st.distance < 15 && st.maneuver?.type !== 'arrive' && st.maneuver?.type !== 'depart') {
            continue
          }
          steps.push({
            instruction: formatOsrmManeuver(st),
            distanceText: formatStepDist(st.distance || 0),
            durationText: st.duration >= 60 ? `${Math.round(st.duration / 60)}分` : '',
            mode: stepMode,
          })
        }
      })

      return {
        id: `osrm-${mode}-${rIdx}`,
        label: routes.length > 1 ? `方案 ${rIdx + 1}` : meta.label,
        summary:
          mode === 'rail'
            ? '轨道走廊估算（可点下方查看实时班次换乘）'
            : mode === 'bus'
              ? '公交走廊估算（可点下方查看实时线路换乘）'
              : `${waypoints[0]?.title || '起点'} → ${waypoints[waypoints.length - 1]?.title || '终点'}`,
        distanceKm: km,
        durationMin: durMin,
        source: 'osrm' as const,
        steps,
      }
    })
  } catch {
    const fb = buildFallbackRoute(waypoints, mode)
    return [
      {
        id: `est-${mode}`,
        label: meta.label,
        summary: `${waypoints[0]?.title || '起点'} → ${waypoints[waypoints.length - 1]?.title || '终点'}`,
        distanceKm: fb.distanceKm,
        durationMin: fb.durationMin,
        source: 'estimate',
        steps: fb.legs.map((l) => ({
          instruction: `${l.fromTitle} → ${l.toTitle}`,
          distanceText: `${l.distanceKm} km`,
          durationText: formatRouteDuration(l.durationMin),
          mode:
            mode === 'walking'
              ? 'walk'
              : mode === 'cycling'
                ? 'cycle'
                : mode === 'rail'
                  ? 'rail'
                  : mode === 'bus'
                    ? 'bus'
                    : 'drive',
        })),
      },
    ]
  }
}


