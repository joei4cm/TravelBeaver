import type { ImportedPlaceDraft, PlaceCategory, TravelStop } from '../types/travel'
import { haversineKm, minutesToHHMM } from './format'

function uid(prefix = 'imp'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36)}`
}

function guessCategory(text: string): PlaceCategory {
  const lower = text.toLowerCase()
  if (/(museum|gallery|exhibition|博物馆|美术馆|艺术馆|纪念馆)/.test(lower))
    return 'museum'
  if (/(cafe|coffee|matcha|tea|bakery|咖啡|茶|抹茶|甜品|烘焙)/.test(lower))
    return 'cafe'
  if (/(restaurant|ramen|sushi|bar|bistro|izakaya|dining|餐厅|餐馆|拉面|寿司|美食|食堂|居酒屋|饭|烤肉|火锅)/.test(lower))
    return 'food'
  if (/(hotel|ryokan|inn|hostel|resort|villa|airbnb|酒店|旅馆|民宿|温泉|lodge|住宿)/.test(lower))
    return 'stay'
  if (/(station|airport|port|terminal|pier|train|bus|flight|车站|机场|港口|新干线|地铁|高铁)/.test(lower))
    return 'transit'
  if (/(market|mall|shop|store|book|department|plaza|市场|书店|商店|商场|购物|选物|百货)/.test(lower))
    return 'shop'
  if (/(park|forest|bamboo|beach|mountain|lake|waterfall|garden|island|公园|竹林|海滩|山|湖|瀑布|庭园|自然)/.test(lower))
    return 'nature'
  return 'sight'
}

/**
 * Parses pasted Google Maps URLs, plain coordinate pairs, or "Name @ lat,lng" lines.
 */
export function parseGoogleMapsText(rawText: string): ImportedPlaceDraft[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const results: ImportedPlaceDraft[] = []

  for (const line of lines) {
    // 1. Google Maps URL with /place/<name>/@lat,lng
    const placeMatch = line.match(
      /maps\/place\/([^/@?]+)\/@(-?\d+\.\d+),(-?\d+\.\d+)/i,
    )
    if (placeMatch) {
      const name = decodeURIComponent(placeMatch[1].replace(/\+/g, ' '))
      results.push({
        id: uid('gm'),
        title: name,
        lat: parseFloat(placeMatch[2]),
        lng: parseFloat(placeMatch[3]),
        category: guessCategory(name),
        googleMapsUrl: line,
        durationMinutes: 90,
        source: 'google_maps',
      })
      continue
    }

    // 2. Google Maps URL with @lat,lng anywhere
    const atMatch = line.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
    if (atMatch && /http/i.test(line)) {
      const queryName = line.match(/[?&]q=([^&]+)/)
      const name = queryName
        ? decodeURIComponent(queryName[1].replace(/\+/g, ' '))
        : `导入地点 ${results.length + 1}`
      results.push({
        id: uid('gm'),
        title: name,
        lat: parseFloat(atMatch[1]),
        lng: parseFloat(atMatch[2]),
        category: guessCategory(name),
        googleMapsUrl: line,
        durationMinutes: 90,
        source: 'google_maps',
      })
      continue
    }

    // 3. Google Maps URL with ?q=lat,lng or !3dLAT!4dLNG
    const d3d4 = line.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
    if (d3d4) {
      const pName = line.match(/place\/([^/]+)/)
      const name = pName
        ? decodeURIComponent(pName[1].replace(/\+/g, ' '))
        : `地图收藏地点 ${results.length + 1}`
      results.push({
        id: uid('gm'),
        title: name,
        lat: parseFloat(d3d4[1]),
        lng: parseFloat(d3d4[2]),
        category: guessCategory(name),
        googleMapsUrl: line,
        durationMinutes: 90,
        source: 'google_maps',
      })
      continue
    }

    const qCoord = line.match(/[?&](?:q|query|ll)=(-?\d+\.\d+)(?:%2C|,)\s*(-?\d+\.\d+)/i)
    if (qCoord) {
      const label = line.split(/\s+/)[0].startsWith('http')
        ? `坐标地点 (${Number(qCoord[1]).toFixed(3)}, ${Number(qCoord[2]).toFixed(3)})`
        : line.replace(/https?:\/\/\S+/g, '').trim()
      results.push({
        id: uid('gm'),
        title: label || `坐标地点 ${results.length + 1}`,
        lat: parseFloat(qCoord[1]),
        lng: parseFloat(qCoord[2]),
        category: guessCategory(label),
        googleMapsUrl: line,
        durationMinutes: 90,
        source: 'google_maps',
      })
      continue
    }

    // 4. Plain "Name, lat, lng" or "Name @ lat, lng"
    const namedCoord = line.match(/^(.+?)[,@\s]+(-?\d{1,2}\.\d+)[,\s]+(-?\d{1,3}\.\d+)$/)
    if (namedCoord) {
      const name = namedCoord[1].replace(/[,@|]+$/, '').trim()
      results.push({
        id: uid('gm'),
        title: name || `地点 ${results.length + 1}`,
        lat: parseFloat(namedCoord[2]),
        lng: parseFloat(namedCoord[3]),
        category: guessCategory(name),
        durationMinutes: 90,
        source: 'google_maps',
      })
      continue
    }

    // 5. Bare "lat, lng"
    const bareCoord = line.match(/^(-?\d{1,2}\.\d+)[,\s]+(-?\d{1,3}\.\d+)$/)
    if (bareCoord) {
      results.push({
        id: uid('gm'),
        title: `坐标点 ${Number(bareCoord[1]).toFixed(3)}, ${Number(bareCoord[2]).toFixed(3)}`,
        lat: parseFloat(bareCoord[1]),
        lng: parseFloat(bareCoord[2]),
        category: 'sight',
        durationMinutes: 60,
        source: 'google_maps',
      })
    }
  }

  return results
}

/**
 * Parses Google Takeout GeoJSON ("Saved Places.json"), Google My Maps KML, or simple CSV exports.
 */
export function parseGeoJsonOrCsv(content: string, filename = ''): ImportedPlaceDraft[] {
  const trimmed = content.trim()
  if (!trimmed) return []

  // Try Google My Maps KML first
  if (
    filename.toLowerCase().endsWith('.kml') ||
    trimmed.includes('<kml') ||
    trimmed.includes('<Placemark')
  ) {
    try {
      const parser = new DOMParser()
      const doc = parser.parseFromString(trimmed, 'text/xml')
      const placemarks = Array.from(doc.getElementsByTagName('Placemark'))
      const drafts: ImportedPlaceDraft[] = []
      for (const pm of placemarks) {
        const name = pm.getElementsByTagName('name')[0]?.textContent?.trim()
        const desc = pm.getElementsByTagName('description')[0]?.textContent?.trim()
        const coordText = pm.getElementsByTagName('coordinates')[0]?.textContent?.trim()
        if (!coordText) continue
        const [lngStr, latStr] = coordText.split(/\s+/)[0].split(',')
        const lat = parseFloat(latStr)
        const lng = parseFloat(lngStr)
        if (isNaN(lat) || isNaN(lng)) continue
        const title = name || `My Maps 地点 ${drafts.length + 1}`
        drafts.push({
          id: uid('kml'),
          title,
          lat,
          lng,
          category: guessCategory(title),
          notes: desc ? desc.replace(/<[^>]+>/g, '').slice(0, 180) : undefined,
          durationMinutes: 90,
          source: 'google_maps',
        })
      }
      if (drafts.length > 0) return drafts
    } catch {
      // Fall through to JSON / CSV
    }
  }

  // Try JSON / GeoJSON next
  if (trimmed.startsWith('{') || trimmed.startsWith('[') || filename.endsWith('.json') || filename.endsWith('.geojson')) {
    try {
      const data = JSON.parse(trimmed)
      const features = Array.isArray(data)
        ? data
        : Array.isArray(data.features)
          ? data.features
          : []
      const drafts: ImportedPlaceDraft[] = []

      for (const item of features) {
        if (item?.geometry?.coordinates && Array.isArray(item.geometry.coordinates)) {
          const [lng, lat] = item.geometry.coordinates
          if (typeof lat === 'number' && typeof lng === 'number' && !(lat === 0 && lng === 0)) {
            const props = item.properties || {}
            const loc = props.location || {}
            const title =
              loc.name || props.Title || props.name || `收藏地点 ${drafts.length + 1}`
            drafts.push({
              id: uid('gj'),
              title: String(title),
              lat,
              lng,
              address: loc.address || props.address,
              googleMapsUrl: props['Google Maps URL'] || props.url,
              category: guessCategory(String(title)),
              notes: props.Comment || props.notes,
              durationMinutes: 90,
              source: 'geojson',
            })
          }
        } else if (typeof item?.lat === 'number' && typeof item?.lng === 'number') {
          const title = item.title || item.name || `地点 ${drafts.length + 1}`
          drafts.push({
            id: uid('gj'),
            title: String(title),
            lat: item.lat,
            lng: item.lng,
            address: item.address,
            category: guessCategory(String(title)),
            notes: item.notes,
            durationMinutes: item.durationMinutes || 90,
            source: 'geojson',
          })
        }
      }
      return drafts
    } catch {
      // Fall through to CSV parser
    }
  }

  // CSV parser: expects header or "name,lat,lng[,notes]"
  const lines = trimmed.split(/\r?\n/).filter(Boolean)
  const drafts: ImportedPlaceDraft[] = []
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(',').map((p) => p.trim().replace(/^"|"$/g, ''))
    if (parts.length < 3) continue
    const lat = parseFloat(parts[1])
    const lng = parseFloat(parts[2])
    if (isNaN(lat) || isNaN(lng)) continue // skips header row
    drafts.push({
      id: uid('csv'),
      title: parts[0] || `地点 ${drafts.length + 1}`,
      lat,
      lng,
      category: guessCategory(parts[0]),
      notes: parts[3] || '',
      durationMinutes: 90,
      source: 'geojson',
    })
  }
  return drafts
}

/**
 * Smart Itinerary Generator:
 * Orders imported places using nearest-neighbor geographic routing
 * and distributes them evenly across the requested number of days with realistic start times.
 */
export function buildOptimizedStops(
  places: ImportedPlaceDraft[],
  days: number,
  currency = 'JPY',
  startDayOffset = 0,
): TravelStop[] {
  if (!places.length) return []
  const safeDays = Math.max(1, days)

  // Nearest-neighbor ordering starting from the first place
  const remaining = [...places]
  const ordered: ImportedPlaceDraft[] = [remaining.shift()!]
  while (remaining.length) {
    const last = ordered[ordered.length - 1]
    let bestIdx = 0
    let bestDist = Infinity
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineKm(last.lat, last.lng, remaining[i].lat, remaining[i].lng)
      if (d < bestDist) {
        bestDist = d
        bestIdx = i
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0])
  }

  const perDay = Math.ceil(ordered.length / safeDays)
  const stops: TravelStop[] = []
  const dayCursorMinutes: Record<number, number> = {}
  const dayOrder: Record<number, number> = {}

  ordered.forEach((p, idx) => {
    const dayIndex = startDayOffset + Math.floor(idx / perDay)
    const order = dayOrder[dayIndex] ?? 0
    const startMin = dayCursorMinutes[dayIndex] ?? 9 * 60 // start at 09:00

    stops.push({
      id: uid('st'),
      dayIndex,
      order,
      title: p.title,
      category: p.category,
      status: 'planned',
      lat: p.lat,
      lng: p.lng,
      address: p.address,
      startTime: minutesToHHMM(startMin),
      durationMinutes: p.durationMinutes || 90,
      cost: 0,
      currency,
      notes: p.notes || '',
      googleMapsUrl:
        p.googleMapsUrl ||
        `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`,
      source: p.source,
    })

    dayOrder[dayIndex] = order + 1
    // Add visit duration + 30 min buffer/transit
    dayCursorMinutes[dayIndex] = startMin + (p.durationMinutes || 90) + 30
  })

  return stops
}
