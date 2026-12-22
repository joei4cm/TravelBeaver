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
    url: 'https://mt{s}.google.com/vt/lyrs=m&hl=zh-CN&x={x}&y={y}&z={z}',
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
  const osmLayerRef = useRef<L.TileLayer | null>(null)
  const googleLayerRef = useRef<L.TileLayer | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const requestIdRef = useRef(0)

  // Initialize Leaflet map once with TWO persistent panes (OSM & Google)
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

    const osmPane = map.createPane('osmPane')
    osmPane.style.zIndex = '200'
    const googlePane = map.createPane('googlePane')
    googlePane.style.zIndex = '201'

    osmLayerRef.current = L.tileLayer(TILE_CONFIG.osm.url, {
      pane: 'osmPane',
      maxZoom: TILE_CONFIG.osm.maxZoom,
      attribution: TILE_CONFIG.osm.attribution,
    }).addTo(map)

    googleLayerRef.current = L.tileLayer(TILE_CONFIG.google.url, {
      pane: 'googlePane',
      subdomains: ['0', '1', '2', '3'],
      maxZoom: TILE_CONFIG.google.maxZoom,
      attribution: TILE_CONFIG.google.attribution,
    }).addTo(map)

    routeLayerRef.current = L.layerGroup().addTo(map)
    markersLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    // Ensure Leaflet measures container cleanly after mount animation
    setTimeout(() => map.invalidateSize(), 120)

    return () => {
      map.remove()
      mapRef.current = null
      osmLayerRef.current = null
      googleLayerRef.current = null
      markersLayerRef.current = null
      routeLayerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact])

  // Switch visibility instantly between persistent OSM & Google panes (zero blank screens!)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const osmPane = map.getPane('osmPane')
    const googlePane = map.getPane('googlePane')

    if (osmPane && googlePane) {
      if (mapEngine === 'google') {
        osmPane.style.opacity = '0'
        osmPane.style.pointerEvents = 'none'
        googlePane.style.opacity = '1'
        googlePane.style.zIndex = '202'
        osmPane.style.zIndex = '200'
        googleLayerRef.current?.redraw()
      } else {
        googlePane.style.opacity = '0'
        googlePane.style.pointerEvents = 'none'
        osmPane.style.opacity = '1'
        osmPane.style.zIndex = '202'
        googlePane.style.zIndex = '200'
        osmLayerRef.current?.redraw()
      }
    }

    if (map.attributionControl) {
      map.attributionControl.removeAttribution(TILE_CONFIG.osm.attribution)
      map.attributionControl.removeAttribution(TILE_CONFIG.google.attribution)
      map.attributionControl.addAttribution(TILE_CONFIG[mapEngine].attribution)
    }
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

        const lineColor = activeDay === 'all' ? getDayColor(dayIdx) : modeMeta.color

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

  return <div ref={containerRef} className="map-container" />
}
