import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { MapEngine, RouteResult, TravelMode, TravelStop } from '../types/travel'
import { CATEGORY_META, getDayColor } from '../utils/format'
import { fetchRoadRoute, TRAVEL_MODE_META } from '../utils/routing'

interface MapViewProps {
  stops: TravelStop[]
  activeDay: number | 'all'
  selectedStopId: string | null
  onSelectStop: (stopId: string) => void
  mapEngine?: MapEngine
  travelMode?: TravelMode
  onRouteLoaded?: (result: RouteResult | null, loading: boolean) => void
  compact?: boolean
}

const TILE_CONFIG: Record<MapEngine, { url: string; attribution: string; maxZoom: number }> = {
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  google: {
    url: 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Maps',
    maxZoom: 20,
  },
}

export function MapView({
  stops,
  activeDay,
  selectedStopId,
  onSelectStop,
  mapEngine = 'osm',
  travelMode = 'driving',
  onRouteLoaded,
  compact = false,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const requestIdRef = useRef(0)

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      zoomControl: false,
      scrollWheelZoom: !compact,
      attributionControl: !compact,
    }).setView([35.004, 135.755], 12)

    if (!compact) {
      L.control.zoom({ position: 'bottomright' }).addTo(map)
    }

    const cfg = TILE_CONFIG[mapEngine]
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map)

    routeLayerRef.current = L.layerGroup().addTo(map)
    markersLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      tileLayerRef.current = null
      markersLayerRef.current = null
      routeLayerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact])

  // Switch tile engine dynamically between OpenStreetMap and Google Maps
  useEffect(() => {
    const map = mapRef.current
    const layer = tileLayerRef.current
    if (!map || !layer) return
    const cfg = TILE_CONFIG[mapEngine]
    const prevAttr = mapEngine === 'osm' ? TILE_CONFIG.google.attribution : TILE_CONFIG.osm.attribution
    if (map.attributionControl) {
      map.attributionControl.removeAttribution(prevAttr)
      map.attributionControl.addAttribution(cfg.attribution)
    }
    layer.options.maxZoom = cfg.maxZoom
    layer.setUrl(cfg.url, false)
    layer.redraw()
  }, [mapEngine])

  // Draw markers + fetch real road-following routes per day
  useEffect(() => {
    const map = mapRef.current
    const markersGroup = markersLayerRef.current
    const routeGroup = routeLayerRef.current
    if (!map || !markersGroup || !routeGroup) return

    markersGroup.clearLayers()
    routeGroup.clearLayers()

    const visibleStops =
      activeDay === 'all' ? stops : stops.filter((s) => s.dayIndex === activeDay)

    if (!visibleStops.length) {
      onRouteLoaded?.(null, false)
      return
    }

    // Group stops by day
    const byDay = new Map<number, TravelStop[]>()
    visibleStops.forEach((s) => {
      const list = byDay.get(s.dayIndex) || []
      list.push(s)
      byDay.set(s.dayIndex, list)
    })

    const allLatLngs: L.LatLngExpression[] = []

    byDay.forEach((dayStops, dayIdx) => {
      const sorted = [...dayStops].sort((a, b) => a.order - b.order)
      const markerColor = getDayColor(dayIdx)

      sorted.forEach((stop, idx) => {
        allLatLngs.push([stop.lat, stop.lng])
        const isSelected = stop.id === selectedStopId
        const icon = L.divIcon({
          className: '',
          html: `<div class="tb-marker ${isSelected ? 'selected' : ''}" style="background:${markerColor}"><span>${idx + 1}</span></div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 29],
          popupAnchor: [0, -28],
        })

        const marker = L.marker([stop.lat, stop.lng], { icon }).addTo(markersGroup)
        if (!compact) {
          marker.bindPopup(
            `<div style="min-width:185px">
              <div style="font-size:11px;font-weight:600;color:${markerColor};margin-bottom:2px">Day ${stop.dayIndex + 1} · ${stop.startTime} · ${CATEGORY_META[stop.category].label}</div>
              <div style="font-size:14px;font-weight:600;color:#1f2421;margin-bottom:4px">${stop.title}</div>
              ${stop.notes ? `<div style="font-size:12px;color:#535954;line-height:1.45">${stop.notes}</div>` : ''}
            </div>`,
          )
        }
        marker.on('click', () => onSelectStop(stop.id))
      })
    })

    if (selectedStopId && !compact) {
      const target = visibleStops.find((s) => s.id === selectedStopId)
      if (target) {
        map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 14), {
          duration: 0.5,
        })
      }
    } else if (allLatLngs.length === 1) {
      map.setView(allLatLngs[0], 13)
    } else if (allLatLngs.length > 1) {
      map.fitBounds(L.latLngBounds(allLatLngs), {
        padding: compact ? [24, 24] : [58, 58],
        maxZoom: 15,
      })
    }

    // Fetch real road-following routes via OSRM
    const reqId = ++requestIdRef.current
    const modeMeta = TRAVEL_MODE_META[travelMode]
    onRouteLoaded?.(null, true)

    const dayEntries = Array.from(byDay.entries()).filter(([, list]) => list.length >= 2)
    if (!dayEntries.length) {
      onRouteLoaded?.(null, false)
      return
    }

    Promise.all(
      dayEntries.map(async ([dayIdx, dayStops]) => {
        const sorted = [...dayStops].sort((a, b) => a.order - b.order)
        const result = await fetchRoadRoute(sorted, travelMode)
        return { dayIdx, result }
      }),
    ).then((results) => {
      if (requestIdRef.current !== reqId || !routeLayerRef.current) return
      routeLayerRef.current.clearLayers()

      let totalDistance = 0
      let totalDuration = 0
      const allLegs = []
      let anyFallback = false

      for (const { dayIdx, result } of results) {
        totalDistance += result.distanceKm
        totalDuration += result.durationMin
        allLegs.push(...result.legs)
        if (result.isFallback) anyFallback = true

        const lineColor =
          activeDay === 'all' ? getDayColor(dayIdx) : modeMeta.color

        // White outer casing so road route pops cleanly on both OSM and Google Maps
        L.polyline(result.coordinates, {
          color: '#FFFDF9',
          weight: modeMeta.weight + 3,
          opacity: 0.85,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(routeLayerRef.current)

        L.polyline(result.coordinates, {
          color: lineColor,
          weight: modeMeta.weight,
          opacity: modeMeta.opacity,
          dashArray: modeMeta.dashArray,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(routeLayerRef.current)
      }

      onRouteLoaded?.(
        {
          coordinates: [],
          distanceKm: Math.round(totalDistance * 10) / 10,
          durationMin: totalDuration,
          legs: allLegs,
          isFallback: anyFallback,
          mode: travelMode,
        },
        false,
      )
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stops, activeDay, selectedStopId, travelMode, compact])

  return (
    <div
      ref={containerRef}
      className={`map-container map-engine-${mapEngine}`}
    />
  )
}
