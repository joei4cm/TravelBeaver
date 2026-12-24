import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import {
  Bike,
  Bus,
  Car,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Eye,
  Flag,
  Footprints,
  GripVertical,
  MapPinPlus,
  Maximize2,
  Minimize2,
  Navigation,
  Pencil,
  Star,
  TrainFront,
  Trash2,
  X,
} from 'lucide-react'
import type {
  DetailedRouteOption,
  ExplorePlace,
  MapEngine,
  PlaceCategory,
  RouteResult,
  TravelMode,
  TravelStop,
} from '../types/travel'
import { CATEGORY_META, formatCurrency, formatDuration, getDayColor, STATUS_META } from '../utils/format'
import { searchNearbyGooglePlaces } from '../utils/googleMapsApi'
import {
  buildGoogleMapsDirectionsUrl,
  computeBearingDeg,
  fetchDetailedRouteOptions,
  fetchRoadRoute,
  formatRouteDuration,
  snapToNearestRoad,
  TRAVEL_MODE_META,
} from '../utils/routing'
import {
  getDayStays,
  getTransitMeta,
  isLongTransit,
  isSightStop,
  isStay,
} from '../utils/stayTransit'
import { StreetViewPane } from './StreetViewPane'

interface MapViewProps {
  stops: TravelStop[]
  previewPlaces?: ExplorePlace[]
  activeDay: number | 'all'
  selectedStopId: string | null
  focusPoint?: {
    lat: number
    lng: number
    label?: string
    zoom?: number
    bounds?: [[number, number], [number, number]]
  } | null
  isMaximized?: boolean
  onSelectStop: (stopId: string) => void
  onClearSelectedStop?: () => void
  onToggleStopDone?: (stopId: string) => void
  onEditStop?: (stop: TravelStop) => void
  onPickCoordinate?: (place: ExplorePlace) => void
  onExploreAt?: (lat: number, lng: number) => void
  selectedExploreId?: string | null
  onSelectExplorePlace?: (id: string) => void
  onCopyText?: (text: string) => void
  mapEngine?: MapEngine
  travelMode?: TravelMode
  onChangeTravelMode?: (mode: TravelMode) => void
  onRouteLoaded?: (result: RouteResult | null, loading: boolean) => void
  compact?: boolean
}

interface CoordPoint {
  lat: number
  lng: number
  rawLat?: number
  rawLng?: number
  label?: string
  address?: string
  category?: PlaceCategory
  rating?: number
  userRatingCount?: number
  editorialSummary?: string
  openNow?: boolean
  priceLevel?: string
  reviews?: ExplorePlace['reviews']
  googleMapsUri?: string
  loading?: boolean
  nearby?: ExplorePlace[]
}

interface ContextMenuState {
  x: number
  y: number
  lat: number
  lng: number
}

const TILE_CONFIG: Record<MapEngine, { url: string; attribution: string; maxZoom: number }> = {
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  google: {
    url: 'https://mt{s}.google.com/vt/lyrs=m&hl=zh-CN&scale=2&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Maps',
    maxZoom: 20,
  },
}

function inferCategoryFromOsm(data: { class?: string; type?: string }): PlaceCategory {
  const c = data.class || ''
  const t = data.type || ''
  if (/museum|gallery/.test(t)) return 'museum'
  if (/cafe|coffee|tea|bakery/.test(t)) return 'cafe'
  if (c === 'amenity' && /restaurant|fast_food|bar|pub|food_court/.test(t)) return 'food'
  if (c === 'leisure' || /park|garden|viewpoint|nature|beach/.test(t)) return 'nature'
  if (c === 'shop' || /mall|department_store|books/.test(t)) return 'shop'
  if (/hotel|hostel|guest_house|resort/.test(t)) return 'stay'
  if (/station|subway|tram|bus_stop|airport|ferry/.test(t)) return 'transit'
  return 'sight'
}

async function reverseGeocode(
  lat: number,
  lng: number,
): Promise<{
  title: string
  address: string
  category?: PlaceCategory
  rating?: number
  lat: number
  lng: number
  nearby: ExplorePlace[]
}> {
  // 1. Prefer Google Places Nearby Search to snap directly onto real POIs (attractions, restaurants, stations)
  const gNearby = await searchNearbyGooglePlaces(lat, lng, 90)
  if (gNearby.length > 0) {
    const top = gNearby[0]
    return {
      title: top.title,
      address: top.address || top.subtitle || '',
      category: top.category,
      rating: top.rating,
      lat: top.lat,
      lng: top.lng,
      nearby: gNearby,
    }
  }

  // 2. Fallback: Nominatim with namedetails=1 to prefer real POI names over street/house numbers
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&namedetails=1&addressdetails=1`,
      { headers: { 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' } },
    )
    if (!res.ok) throw new Error('rev failed')
    const data = await res.json()
    const addr = data?.display_name || ''
    const nd = data?.namedetails || {}
    const poiName = nd['name:zh'] || nd['name:zh-Hans'] || nd['name:zh-CN'] || data?.name || nd.name || ''
    const title = poiName || addr.split(',')[0]?.trim() || `地图选点 (${lat.toFixed(4)}, ${lng.toFixed(4)})`
    return {
      title,
      address: addr,
      category: inferCategoryFromOsm(data || {}),
      lat,
      lng,
      nearby: [],
    }
  } catch {
    return {
      title: `地图选点 (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lat,
      lng,
      nearby: [],
    }
  }
}

export function MapView({
  stops,
  previewPlaces = [],
  activeDay,
  selectedStopId,
  focusPoint = null,
  isMaximized = false,
  onSelectStop,
  onClearSelectedStop,
  onToggleStopDone,
  onEditStop,
  onPickCoordinate,
  onExploreAt,
  selectedExploreId = null,
  onSelectExplorePlace,
  onCopyText,
  mapEngine = 'google',
  travelMode = 'rail',
  onChangeTravelMode,
  onRouteLoaded,
  compact = false,
}: MapViewProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const osmLayerRef = useRef<L.TileLayer | null>(null)
  const googleLayerRef = useRef<L.TileLayer | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const customLayerRef = useRef<L.LayerGroup | null>(null)
  const requestIdRef = useRef(0)
  const lastFitKeyRef = useRef<string>('')
  const lastSelectedIdRef = useRef<string | null>(null)

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [selectedPoint, setSelectedPoint] = useState<CoordPoint | null>(null)
  const [originPt, setOriginPt] = useState<CoordPoint | null>(null)
  const [destPt, setDestPt] = useState<CoordPoint | null>(null)
  const [customRoute, setCustomRoute] = useState<RouteResult | null>(null)
  const [routePopover, setRoutePopover] = useState<{
    x: number
    y: number
    title: string
    distanceKm: number
    durationMin: number
    waypoints: TravelStop[]
    options: DetailedRouteOption[]
    loading: boolean
    selectedOptionId: string | null
  } | null>(null)
  const routeDetailReqRef = useRef(0)

  useEffect(() => {
    if (!contextMenu && !routePopover) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null)
        setRoutePopover(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [contextMenu, routePopover])

  const loadPopoverDetails = (waypoints: TravelStop[], mode: TravelMode, reqTitle: string) => {
    const rid = ++routeDetailReqRef.current
    setRoutePopover((prev) =>
      prev && prev.title === reqTitle
        ? { ...prev, loading: true, options: [], selectedOptionId: null }
        : prev,
    )
    fetchDetailedRouteOptions(waypoints, mode).then((opts) => {
      if (routeDetailReqRef.current !== rid) return
      setRoutePopover((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              options: opts,
              selectedOptionId: opts[0]?.id || null,
              distanceKm: opts[0]?.distanceKm ?? prev.distanceKm,
              durationMin: opts[0]?.durationMin ?? prev.durationMin,
            }
          : prev,
      )
    })
  }

  const openRoutePopover = (
    e: L.LeafletMouseEvent,
    title: string,
    distanceKm: number,
    durationMin: number,
    waypoints: TravelStop[],
  ) => {
    const rect = wrapperRef.current?.getBoundingClientRect()
    if (!rect) return
    const x = Math.min(Math.max(12, e.originalEvent.clientX - rect.left - 160), Math.max(12, rect.width - 332))
    const y = Math.min(Math.max(58, e.originalEvent.clientY - rect.top - 100), Math.max(58, rect.height - 340))
    setContextMenu(null)
    setSelectedPoint(null)
    setRoutePopover({
      x,
      y,
      title,
      distanceKm,
      durationMin,
      waypoints,
      options: [],
      loading: true,
      selectedOptionId: null,
    })
    loadPopoverDetails(waypoints, travelMode, title)
  }
  const [streetViewTarget, setStreetViewTarget] = useState<{
    lat: number
    lng: number
    origLat: number
    origLng: number
    roadLat?: number
    roadLng?: number
    roadName?: string
    heading: number
    mode: 'road' | 'exact'
    snapping?: boolean
    title: string
  } | null>(null)
  const [streetViewExpanded, setStreetViewExpanded] = useState(false)

  const openStreetView = (
    poiLat: number,
    poiLng: number,
    title: string,
    rawLat?: number,
    rawLng?: number,
  ) => {
    const hasRawClick = rawLat !== undefined && rawLng !== undefined
    const seedLat = hasRawClick ? rawLat : poiLat
    const seedLng = hasRawClick ? rawLng : poiLng

    // If user clicked directly on the map/road, stay precisely at that point (no forced OSRM jump/drift).
    if (hasRawClick) {
      setStreetViewTarget({
        lat: seedLat,
        lng: seedLng,
        origLat: poiLat,
        origLng: poiLng,
        roadLat: seedLat,
        roadLng: seedLng,
        heading: 0,
        mode: 'exact',
        snapping: false,
        title,
      })
      return
    }

    // Saved stop cards have building/POI interior coords — snap to nearest road outdoors
    setStreetViewTarget({
      lat: seedLat,
      lng: seedLng,
      origLat: poiLat,
      origLng: poiLng,
      heading: 0,
      mode: 'road',
      snapping: true,
      title,
    })
    snapToNearestRoad(seedLat, seedLng).then((road) => {
      setStreetViewTarget((prev) => {
        if (!prev || prev.origLat !== poiLat || prev.origLng !== poiLng || !prev.snapping) {
          return prev
        }
        if (!road) {
          return { ...prev, snapping: false }
        }
        const heading = Math.round(computeBearingDeg(road.lat, road.lng, poiLat, poiLng))
        return {
          ...prev,
          lat: prev.mode === 'road' ? road.lat : prev.origLat,
          lng: prev.mode === 'road' ? road.lng : prev.origLng,
          roadLat: road.lat,
          roadLng: road.lng,
          roadName: road.roadName,
          heading: Number.isFinite(heading) ? heading : 0,
          snapping: false,
        }
      })
    })
  }

  // Dedicated Leaflet marker + rotating heading cone synced live with StreetViewPanorama
  const svMarkerRef = useRef<L.Marker | null>(null)
  const svConeRef = useRef<HTMLDivElement | null>(null)
  const svLivePosRef = useRef<{ lat: number; lng: number } | null>(null)

  const handleSvPositionChange = (nLat: number, nLng: number) => {
    svLivePosRef.current = { lat: nLat, lng: nLng }
    if (svMarkerRef.current) {
      svMarkerRef.current.setLatLng([nLat, nLng])
    }
    const map = mapRef.current
    if (map) {
      const inner = map.getBounds().pad(-0.18)
      if (!inner.contains([nLat, nLng])) {
        map.panTo([nLat, nLng], { animate: true, duration: 0.35 })
      }
    }
  }

  const handleSvHeadingChange = (deg: number) => {
    const el = svConeRef.current || document.getElementById('tb-sv-cone')
    if (el) {
      el.style.transform = `rotate(${deg}deg)`
      svConeRef.current = el as HTMLDivElement
    }
  }

  useEffect(() => {
    const map = mapRef.current
    if (!map || compact) return
    if (!streetViewTarget) {
      if (svMarkerRef.current) {
        svMarkerRef.current.remove()
        svMarkerRef.current = null
        svConeRef.current = null
        svLivePosRef.current = null
      }
      return
    }
    const startLat = streetViewTarget.lat
    const startLng = streetViewTarget.lng
    const startHeading = streetViewTarget.mode === 'road' ? streetViewTarget.heading : 0
    if (!svMarkerRef.current) {
      const svIcon = L.divIcon({
        className: '',
        html: `
          <div style="position:relative;width:64px;height:64px;pointer-events:none;">
            <div id="tb-sv-cone" style="position:absolute;inset:0;transform:rotate(${startHeading}deg);transform-origin:32px 32px;transition:transform 40ms linear;">
              <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
                <defs>
                  <radialGradient id="tbSvGrad" cx="32" cy="32" r="30" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stop-color="#1D4E89" stop-opacity="0.58"/>
                    <stop offset="100%" stop-color="#1D4E89" stop-opacity="0.02"/>
                  </radialGradient>
                </defs>
                <path d="M32 32 L15 6 A32 32 0 0 1 49 6 Z" fill="url(#tbSvGrad)"/>
              </svg>
            </div>
            <div style="position:absolute;left:23px;top:23px;width:18px;height:18px;border-radius:50%;background:#1D4E89;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.42);"></div>
          </div>
        `,
        iconSize: [64, 64],
        iconAnchor: [32, 32],
      })
      svMarkerRef.current = L.marker([startLat, startLng], {
        icon: svIcon,
        zIndexOffset: 950,
        interactive: false,
      }).addTo(map)
    } else {
      svMarkerRef.current.setLatLng([startLat, startLng])
      handleSvHeadingChange(startHeading)
    }
    svLivePosRef.current = { lat: startLat, lng: startLng }
  }, [compact, streetViewTarget])

  // Keep Street View synchronized when it is already open and user clicks another place/stop
  const streetViewOpenRef = useRef(false)
  const lastSvKeyRef = useRef('')
  useEffect(() => {
    streetViewOpenRef.current = Boolean(streetViewTarget)
    if (!streetViewTarget) lastSvKeyRef.current = ''
  }, [streetViewTarget])

  useEffect(() => {
    if (compact || !streetViewOpenRef.current) return
    if (selectedPoint && !selectedPoint.loading) {
      const key = `pt:${selectedPoint.lat.toFixed(5)},${selectedPoint.lng.toFixed(5)}`
      if (lastSvKeyRef.current !== key) {
        lastSvKeyRef.current = key
        openStreetView(
          selectedPoint.lat,
          selectedPoint.lng,
          selectedPoint.label || '街景预览',
          selectedPoint.rawLat,
          selectedPoint.rawLng,
        )
      }
      return
    }
    if (!selectedPoint && selectedStopId) {
      const st = stops.find((s) => s.id === selectedStopId)
      if (st) {
        const key = `st:${st.id}`
        if (lastSvKeyRef.current !== key) {
          lastSvKeyRef.current = key
          openStreetView(st.lat, st.lng, st.title)
        }
      }
    }
  }, [compact, selectedPoint, selectedStopId, stops])

  // Initialize Leaflet map once with persistent OSM & Google panes
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      zoomControl: false,
      scrollWheelZoom: !compact,
      attributionControl: !compact,
      preferCanvas: true,
      inertia: true,
      zoomAnimation: true,
      fadeAnimation: true,
      markerZoomAnimation: true,
      touchZoom: true,
      bounceAtZoomLimits: false,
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
      detectRetina: true,
      updateWhenIdle: false,
      keepBuffer: 3,
    })

    googleLayerRef.current = L.tileLayer(TILE_CONFIG.google.url, {
      pane: 'googlePane',
      subdomains: ['0', '1', '2', '3'],
      tileSize: 256,
      maxZoom: TILE_CONFIG.google.maxZoom,
      attribution: TILE_CONFIG.google.attribution,
      updateWhenIdle: false,
      keepBuffer: 3,
    })

    // Only attach the active engine initially so Leaflet never double-fetches tiles
    if (mapEngine === 'google') {
      googleLayerRef.current.addTo(map)
      osmPane.style.display = 'none'
    } else {
      osmLayerRef.current.addTo(map)
      googlePane.style.display = 'none'
    }

    routeLayerRef.current = L.layerGroup().addTo(map)
    markersLayerRef.current = L.layerGroup().addTo(map)
    customLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    if (!compact) {
      // Tap / left-click: snap to nearest real attraction, restaurant, or POI on the map
      map.on('click', (e: L.LeafletMouseEvent) => {
        setContextMenu(null)
        setRoutePopover(null)
        onClearSelectedStop?.()
        const { lat, lng } = e.latlng
        setSelectedPoint({ lat, lng, rawLat: lat, rawLng: lng, label: '正在识别附近地点…', loading: true })
        reverseGeocode(lat, lng).then((info) => {
          setSelectedPoint((prev) =>
            prev && prev.loading && Math.abs(prev.lat - lat) < 0.0005 && Math.abs(prev.lng - lng) < 0.0005
              ? {
                  lat: info.lat,
                  lng: info.lng,
                  rawLat: lat,
                  rawLng: lng,
                  label: info.title,
                  address: info.address,
                  category: info.category,
                  rating: info.rating,
                  loading: false,
                  nearby: info.nearby,
                }
              : prev,
          )
        })
      })

      // Right-click: open custom context menu for origin/destination/add/copy
      map.on('contextmenu', (e: L.LeafletMouseEvent) => {
        e.originalEvent.preventDefault()
        const rect = wrapperRef.current?.getBoundingClientRect()
        if (!rect) return
        const x = Math.min(Math.max(12, e.originalEvent.clientX - rect.left), rect.width - 216)
        const y = Math.min(Math.max(12, e.originalEvent.clientY - rect.top), rect.height - 332)
        setContextMenu({ x, y, lat: e.latlng.lat, lng: e.latlng.lng })
      })
    }

    setTimeout(() => map.invalidateSize(), 120)

    return () => {
      map.remove()
      mapRef.current = null
      osmLayerRef.current = null
      googleLayerRef.current = null
      markersLayerRef.current = null
      routeLayerRef.current = null
      customLayerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact])

  // Switch tile engine cleanly: hide inactive pane with display:none so it never decodes/renders during pan/zoom
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const osmPane = map.getPane('osmPane')
    const googlePane = map.getPane('googlePane')
    const osmLayer = osmLayerRef.current
    const googleLayer = googleLayerRef.current

    if (osmPane && googlePane && osmLayer && googleLayer) {
      if (mapEngine === 'google') {
        if (!map.hasLayer(googleLayer)) googleLayer.addTo(map)
        osmPane.style.display = 'none'
        googlePane.style.display = ''
        googlePane.style.zIndex = '202'
        osmPane.style.zIndex = '200'
      } else {
        if (!map.hasLayer(osmLayer)) osmLayer.addTo(map)
        googlePane.style.display = 'none'
        osmPane.style.display = ''
        osmPane.style.zIndex = '202'
        googlePane.style.zIndex = '200'
      }
    }
    if (map.attributionControl) {
      map.attributionControl.removeAttribution(TILE_CONFIG.osm.attribution)
      map.attributionControl.removeAttribution(TILE_CONFIG.google.attribution)
      map.attributionControl.addAttribution(TILE_CONFIG[mapEngine].attribution)
    }
  }, [mapEngine])

  // Jump viewport ONLY to searched area/place — do NOT drop a pin or treat it as a stop to add!
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focusPoint) return
    setSelectedPoint(null)
    setContextMenu(null)
    if (focusPoint.bounds) {
      map.fitBounds(focusPoint.bounds, { padding: [24, 24], maxZoom: 13, animate: true })
    } else {
      map.flyTo([focusPoint.lat, focusPoint.lng], focusPoint.zoom ?? 12, { duration: 0.55 })
    }
  }, [focusPoint])

  // Re-measure Leaflet canvas when entering/exiting maximized fullscreen mode
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const timer = setTimeout(() => map.invalidateSize(), 180)
    return () => clearTimeout(timer)
  }, [isMaximized])

  // Draw custom selected pin + A/B origin-destination markers + custom A->B route
  useEffect(() => {
    const group = customLayerRef.current
    if (!group || compact) return
    group.clearLayers()

    // Live Explore search result pins — distinct hollow dashed E# badges so they NEVER mix with solid itinerary pins
    previewPlaces.forEach((p, idx) => {
      const isActive = Boolean(selectedExploreId && p.id === selectedExploreId)
      const size = isActive ? 34 : 28
      const icon = L.divIcon({
        className: '',
        html: `<div class="tb-explore-marker ${isActive ? 'active' : ''}" title="${p.title.replace(/"/g, '&quot;')}"><span>E${idx + 1}</span></div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      })
      const marker = L.marker([p.lat, p.lng], {
        icon,
        zIndexOffset: isActive ? 500 : 240,
      }).addTo(group)
      const ratingText = typeof p.rating === 'number' ? ` · ★ ${p.rating}` : ''
      marker.bindTooltip(`探索候选 E${idx + 1} · ${p.title}${ratingText}`, {
        direction: 'top',
        offset: [0, -14],
      })
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e)
        setContextMenu(null)
        onSelectExplorePlace?.(p.id)
        setSelectedPoint({
          lat: p.lat,
          lng: p.lng,
          label: p.title,
          address: p.address,
          category: p.category,
          rating: p.rating,
          userRatingCount: p.userRatingCount,
          editorialSummary: p.editorialSummary,
          openNow: p.openNow,
          priceLevel: p.priceLevel,
          reviews: p.reviews,
          googleMapsUri: p.googleMapsUri,
        })
      })
    })

    if (selectedPoint) {
      const icon = L.divIcon({
        className: '',
        html: `<div style="width:16px;height:16px;border-radius:50%;background:#1F2421;border:3px solid #FFFDF9;box-shadow:0 2px 10px rgba(0,0,0,0.35);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      })
      L.marker([selectedPoint.lat, selectedPoint.lng], { icon }).addTo(group)
    }

    if (originPt) {
      const icon = L.divIcon({
        className: '',
        html: `<div class="tb-marker" style="background:#2D5A4A"><span>起</span></div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 29],
      })
      L.marker([originPt.lat, originPt.lng], { icon }).addTo(group)
    }

    if (destPt) {
      const icon = L.divIcon({
        className: '',
        html: `<div class="tb-marker" style="background:#D97843"><span>终</span></div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 29],
      })
      L.marker([destPt.lat, destPt.lng], { icon }).addTo(group)
    }

    if (originPt && destPt) {
      const tempStops: TravelStop[] = [
        {
          id: 'tmp-a',
          dayIndex: 0,
          order: 0,
          title: originPt.label || '起点',
          category: 'sight',
          status: 'planned',
          lat: originPt.lat,
          lng: originPt.lng,
          startTime: '09:00',
          durationMinutes: 30,
        },
        {
          id: 'tmp-b',
          dayIndex: 0,
          order: 1,
          title: destPt.label || '终点',
          category: 'sight',
          status: 'planned',
          lat: destPt.lat,
          lng: destPt.lng,
          startTime: '10:00',
          durationMinutes: 60,
        },
      ]
      let cancelled = false
      fetchRoadRoute(tempStops, travelMode).then((res) => {
        if (cancelled || !customLayerRef.current) return
        setCustomRoute(res)
        L.polyline(res.coordinates, {
          color: '#FFFDF9',
          weight: 8,
          opacity: 0.92,
          lineCap: 'round',
        }).addTo(customLayerRef.current)
        L.polyline(res.coordinates, {
          color: '#1F2421',
          weight: 4.5,
          opacity: 0.95,
          dashArray: travelMode === 'walking' ? '3 8' : travelMode === 'cycling' ? '10 6' : undefined,
          lineCap: 'round',
        }).addTo(customLayerRef.current)
        if (!compact && onChangeTravelMode) {
          const hit = L.polyline(res.coordinates, {
            color: '#1F2421',
            weight: 18,
            opacity: 0.01,
            className: 'tb-route-hit',
            lineCap: 'round',
          }).addTo(customLayerRef.current)
          hit.on('click', (e: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(e)
            openRoutePopover(
              e,
              `${originPt.label || '起点'} → ${destPt.label || '终点'}`,
              res.distanceKm,
              res.durationMin,
              tempStops,
            )
          })
          hit.bindTooltip(`点击切换交通方式（当前：${TRAVEL_MODE_META[travelMode].label}）`, {
            sticky: true,
            direction: 'top',
          })
        }
      })
      return () => {
        cancelled = true
      }
    } else {
      setCustomRoute(null)
    }
  }, [previewPlaces, selectedExploreId, selectedPoint, streetViewTarget, originPt, destPt, travelMode, compact])

  // Draw itinerary markers + fetch real road-following routes per day
  useEffect(() => {
    const map = mapRef.current
    const markersGroup = markersLayerRef.current
    const routeGroup = routeLayerRef.current
    if (!map || !markersGroup || !routeGroup) return

    markersGroup.clearLayers()
    routeGroup.clearLayers()

    const activeDayStays = activeDay === 'all' ? null : getDayStays(stops, activeDay)
    const visibleStops =
      activeDay === 'all'
        ? stops
        : stops.filter(
            (s) =>
              s.dayIndex === activeDay ||
              (activeDayStays?.activeStays.some((st) => st.id === s.id) ?? false),
          )

    if (!visibleStops.length) {
      onRouteLoaded?.(null, false)
      return
    }

    const byDay = new Map<number, TravelStop[]>()
    const sightDays = new Map<number, TravelStop[]>()
    visibleStops.forEach((s) => {
      const list = byDay.get(s.dayIndex) || []
      list.push(s)
      byDay.set(s.dayIndex, list)
      if (isSightStop(s) && s.dayIndex >= 0) {
        const sList = sightDays.get(s.dayIndex) || []
        sList.push(s)
        sightDays.set(s.dayIndex, sList)
      }
    })

    const allLatLngs: L.LatLngExpression[] = []
    const drawnStayIds = new Set<string>()

    visibleStops.forEach((stop) => {
      if (isStay(stop)) {
        if (drawnStayIds.has(stop.id)) return
        drawnStayIds.add(stop.id)
        allLatLngs.push([stop.lat, stop.lng])
        const isSelected = stop.id === selectedStopId
        const icon = L.divIcon({
          className: '',
          html: `<div class="tb-stay-marker ${isSelected ? 'selected' : ''}" title="${stop.title}"><span>⌂</span></div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
          popupAnchor: [0, -16],
        })
        const marker = L.marker([stop.lat, stop.lng], { icon, zIndexOffset: 240 }).addTo(markersGroup)
        if (!compact) {
          marker.bindTooltip(`住宿：${stop.title}`, { direction: 'top', offset: [0, -16] })
        }
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          setContextMenu(null)
          setSelectedPoint(null)
          onSelectStop(stop.id)
        })
      } else if (isLongTransit(stop)) {
        allLatLngs.push([stop.lat, stop.lng])
        const isSelected = stop.id === selectedStopId
        const tm = getTransitMeta(stop)
        const icon = L.divIcon({
          className: '',
          html: `<div class="tb-transit-marker ${isSelected ? 'selected' : ''}" style="background:${tm.color}" title="${stop.title}"><span>${tm.emoji}</span></div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
          popupAnchor: [0, -15],
        })
        const marker = L.marker([stop.lat, stop.lng], { icon, zIndexOffset: 220 }).addTo(markersGroup)
        if (!compact) {
          marker.bindTooltip(`${tm.label}：${stop.title}`, { direction: 'top', offset: [0, -15] })
        }
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          setContextMenu(null)
          setSelectedPoint(null)
          onSelectStop(stop.id)
        })
      }
    })

    sightDays.forEach((dayStops, dayIdx) => {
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
          marker.bindTooltip(stop.title, { direction: 'top', offset: [0, -28] })
        }
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          setContextMenu(null)
          setSelectedPoint(null)
          onSelectStop(stop.id)
        })
      })
    })

    const fitKey = `${activeDay}|${visibleStops.map((s) => `${s.id}:${s.lat.toFixed(4)},${s.lng.toFixed(4)}`).join(';')}`
    if (selectedStopId && selectedStopId !== lastSelectedIdRef.current && !compact) {
      lastSelectedIdRef.current = selectedStopId
      const target = visibleStops.find((s) => s.id === selectedStopId)
      if (target) {
        map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 14), { duration: 0.5 })
      }
    } else if (fitKey !== lastFitKeyRef.current) {
      lastFitKeyRef.current = fitKey
      lastSelectedIdRef.current = selectedStopId
      if (allLatLngs.length === 1) {
        map.setView(allLatLngs[0], 13)
      } else if (allLatLngs.length > 1) {
        map.fitBounds(L.latLngBounds(allLatLngs), {
          padding: compact ? [24, 24] : [58, 58],
          maxZoom: 15,
        })
      }
    }

    const reqId = ++requestIdRef.current
    const modeMeta = TRAVEL_MODE_META[travelMode]
    onRouteLoaded?.(null, true)

    // Build route chains starting from each day's departure stay -> numbered sights
    const routeChains: { dayIdx: number; waypoints: TravelStop[]; returnTo: TravelStop | null }[] = []
    sightDays.forEach((dayStops, dayIdx) => {
      const sorted = [...dayStops].sort((a, b) => a.order - b.order)
      const info = getDayStays(stops, dayIdx)
      const waypoints = info.departureStay ? [info.departureStay, ...sorted] : sorted
      const returnTo =
        info.eveningStay && sorted.length > 0 && info.eveningStay.id !== sorted[sorted.length - 1].id
          ? info.eveningStay
          : null
      if (waypoints.length >= 2) {
        routeChains.push({ dayIdx, waypoints, returnTo })
      }
    })

    if (!routeChains.length) {
      onRouteLoaded?.(null, false)
      return
    }

    Promise.all(
      routeChains.map(async ({ dayIdx, waypoints, returnTo }) => {
        const result = await fetchRoadRoute(waypoints, travelMode)
        let returnCoords: [number, number][] | null = null
        if (returnTo && waypoints.length > 0) {
          const lastStop = waypoints[waypoints.length - 1]
          if (Math.abs(lastStop.lat - returnTo.lat) > 0.0004 || Math.abs(lastStop.lng - returnTo.lng) > 0.0004) {
            returnCoords = [
              [lastStop.lat, lastStop.lng],
              [returnTo.lat, returnTo.lng],
            ]
          }
        }
        return { dayIdx, result, returnCoords, waypoints }
      }),
    ).then((results) => {
      if (requestIdRef.current !== reqId || !routeLayerRef.current) return
      routeLayerRef.current.clearLayers()

      let totalDistance = 0
      let totalDuration = 0
      const allLegs = []
      let anyFallback = false

      for (const { dayIdx, result, returnCoords, waypoints } of results) {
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

        // Wide invisible hit-target so clicking/tapping a route easily opens mode switcher
        if (!compact && onChangeTravelMode) {
          const hit = L.polyline(result.coordinates, {
            color: lineColor,
            weight: 18,
            opacity: 0.01,
            className: 'tb-route-hit',
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(routeLayerRef.current)
          hit.on('click', (e: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(e)
            openRoutePopover(e, `Day ${dayIdx + 1} 路线`, result.distanceKm, result.durationMin, waypoints)
          })
          hit.bindTooltip(`点击查看路线详情与切换交通方式`, {
            sticky: true,
            direction: 'top',
          })
        }

        // Subtle dashed return line back to evening hotel
        if (returnCoords) {
          L.polyline(returnCoords, {
            color: '#2D5A4A',
            weight: 2.5,
            opacity: 0.6,
            dashArray: '6 8',
            lineCap: 'round',
          }).addTo(routeLayerRef.current)
        }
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

  async function handleAddPoint(
    lat: number,
    lng: number,
    presetLabel?: string,
    presetAddress?: string,
    presetCategory?: PlaceCategory,
    presetRating?: number,
  ) {
    const info = presetLabel
      ? {
          title: presetLabel,
          address: presetAddress || '',
          category: presetCategory || ('sight' as PlaceCategory),
          rating: presetRating,
          lat,
          lng,
        }
      : await reverseGeocode(lat, lng)
    onPickCoordinate?.({
      id: `pick-${Date.now()}`,
      title: info.title,
      subtitle: info.address || undefined,
      category: info.category || 'sight',
      rating: info.rating,
      lat: info.lat,
      lng: info.lng,
      address: info.address || undefined,
      audiences: ['solo', 'couple'],
      notes: info.address ? `地址：${info.address}` : undefined,
      source: 'osm_live',
    })
    setContextMenu(null)
    setSelectedPoint(null)
  }

  const activeStop =
    !compact && !selectedPoint && selectedStopId
      ? stops.find((s) => s.id === selectedStopId) || null
      : null

  return (
    <div ref={wrapperRef} style={{ position: 'relative', flex: 1, width: '100%', height: '100%' }}>
      <div ref={containerRef} className="map-container" />

      {/* Google Maps-style Place Detail Card for already-added itinerary stops */}
      {activeStop && (() => {
        const dayColor = getDayColor(activeStop.dayIndex)
        const catMeta = CATEGORY_META[activeStop.category]
        const stMeta = STATUS_META[activeStop.status]
        const gmapsUrl =
          activeStop.googleMapsUrl ||
          `https://www.google.com/maps/search/?api=1&query=${activeStop.lat},${activeStop.lng}`
        return (
          <div className="map-place-card" role="dialog" aria-label={activeStop.title}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginBottom: 4 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '1px 7px',
                      borderRadius: 'var(--radius-full)',
                      background: dayColor,
                      color: '#fff',
                      fontSize: 10.5,
                      fontWeight: 600,
                    }}
                  >
                    Day {activeStop.dayIndex + 1} · #{activeStop.order + 1}
                  </span>
                  <span className={`badge ${catMeta.bgClass}`} style={{ fontSize: 10.5, padding: '1px 6px' }}>
                    {catMeta.label}
                  </span>
                  <span className={`badge ${stMeta.badgeClass}`} style={{ fontSize: 10.5, padding: '1px 6px' }}>
                    {stMeta.label}
                  </span>
                </div>
                <div className="map-place-title">{activeStop.title}</div>
                {activeStop.subtitle && <div className="map-place-sub">{activeStop.subtitle}</div>}
              </div>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 26, height: 26, flexShrink: 0 }}
                onClick={() => onClearSelectedStop?.()}
                aria-label="关闭地点卡片"
              >
                <X size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12, color: 'var(--ink-secondary)' }}>
              <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Clock size={12.5} style={{ color: 'var(--accent-terracotta)' }} />
                {activeStop.endTime
                  ? `${activeStop.startTime}–${activeStop.endTime}`
                  : `${activeStop.startTime} · ${formatDuration(activeStop.durationMinutes)}`}
              </span>
              {activeStop.cost ? (
                <span className="tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                  {formatCurrency(activeStop.cost, activeStop.currency || 'JPY')}
                </span>
              ) : null}
            </div>

            {activeStop.address && (
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.4 }}>
                {activeStop.address}
              </div>
            )}

            {activeStop.notes && <div className="map-place-notes">{activeStop.notes}</div>}

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {onToggleStopDone && (
                <button
                  type="button"
                  className={`btn btn-sm ${activeStop.status === 'done' ? 'btn-secondary' : 'btn-primary'}`}
                  style={{ height: 31, fontSize: 12, padding: '0 11px' }}
                  onClick={() => onToggleStopDone(activeStop.id)}
                >
                  {activeStop.status === 'done' ? (
                    <>
                      <CheckCircle2 size={13} style={{ color: 'var(--accent-pine)' }} /> 已完成
                    </>
                  ) : (
                    <>
                      <Circle size={13} /> 标记完成
                    </>
                  )}
                </button>
              )}
              {onEditStop && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ height: 31, fontSize: 12, padding: '0 10px' }}
                  onClick={() => onEditStop(activeStop)}
                >
                  <Pencil size={12.5} /> 编辑
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ height: 31, fontSize: 12, padding: '0 10px' }}
                onClick={() => openStreetView(activeStop.lat, activeStop.lng, activeStop.title)}
              >
                <Eye size={13} /> 街景
              </button>
              <a
                href={gmapsUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-sm"
                style={{ height: 31, fontSize: 12, padding: '0 9px', color: 'var(--accent-terracotta)' }}
              >
                导航 <ExternalLink size={12} />
              </a>
            </div>
          </div>
        )
      })()}

      {/* Tap / click quick action card — snaps to real POIs and works identically on touchscreens & desktop */}
      {!compact && selectedPoint && (() => {
        const buildDragPayload = (pt: {
          lat: number
          lng: number
          label?: string
          address?: string
          category?: PlaceCategory
          rating?: number
        }): ExplorePlace => ({
          id: `map-${Date.now().toString(36)}`,
          title: pt.label || '地图选点',
          subtitle: pt.address || '',
          category: pt.category || 'sight',
          lat: pt.lat,
          lng: pt.lng,
          address: pt.address,
          rating: pt.rating,
          audiences: ['solo', 'couple'],
          notes: pt.address || '',
          source: 'osm_live',
        })
        return (
        <div
          className="map-place-card"
          role="dialog"
          aria-label={selectedPoint.label || '地图选点'}
          draggable={!selectedPoint.loading}
          onDragStart={(e) => {
            if (selectedPoint.loading) return
            e.dataTransfer.effectAllowed = 'copy'
            e.dataTransfer.setData(
              'application/x-tb-place',
              JSON.stringify(buildDragPayload(selectedPoint)),
            )
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, fontSize: 13.5, lineHeight: 1.35 }}>
                  {selectedPoint.label}
                </span>
                {selectedPoint.category && !selectedPoint.loading && (
                  <span
                    className={`badge ${CATEGORY_META[selectedPoint.category].bgClass}`}
                    style={{ fontSize: 10.5, padding: '1px 6px' }}
                  >
                    {CATEGORY_META[selectedPoint.category].label}
                  </span>
                )}
                {selectedPoint.rating && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 11, color: '#B87D3B', fontWeight: 600 }}>
                    <Star size={11} fill="#B87D3B" /> {selectedPoint.rating}
                    {typeof selectedPoint.userRatingCount === 'number' && (
                      <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>
                        ({selectedPoint.userRatingCount.toLocaleString()})
                      </span>
                    )}
                  </span>
                )}
                {typeof selectedPoint.openNow === 'boolean' && (
                  <span className={`mw-open-pill ${selectedPoint.openNow ? 'open' : 'closed'}`}>
                    {selectedPoint.openNow ? '营业中' : '已打烊'}
                  </span>
                )}
                {selectedPoint.priceLevel && (
                  <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                    {selectedPoint.priceLevel}
                  </span>
                )}
                {!selectedPoint.loading && (
                  <span className="map-drag-pill" title="拖到左侧某一天或想去清单">
                    <GripVertical size={11} /> 拖到左侧日程
                  </span>
                )}
              </div>
              {selectedPoint.loading ? (
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                  正在查找该位置附近的景点、餐厅与地标…
                </div>
              ) : selectedPoint.address ? (
                <div
                  style={{
                    fontSize: 11.5,
                    color: 'var(--ink-muted)',
                    marginTop: 3,
                    lineHeight: 1.45,
                    wordBreak: 'break-word',
                  }}
                >
                  {selectedPoint.address}
                </div>
              ) : null}
            </div>
            <button
              className="icon-btn"
              style={{ width: 26, height: 26, flexShrink: 0 }}
              onClick={() => setSelectedPoint(null)}
              aria-label="关闭"
            >
              <X size={14} />
            </button>
          </div>

          {!selectedPoint.loading && selectedPoint.editorialSummary && (
            <div className="map-place-notes">{selectedPoint.editorialSummary}</div>
          )}

          {!selectedPoint.loading && selectedPoint.reviews && selectedPoint.reviews.length > 0 && (
            <div className="mw-explore-reviews-box" style={{ marginTop: 0, maxHeight: 180 }}>
              {selectedPoint.reviews.slice(0, 3).map((rv, rIdx) => (
                <div key={rIdx} className="mw-review-item">
                  <div className="mw-review-head">
                    <span className="mw-review-author">{rv.author}</span>
                    <span className="mw-review-meta">
                      {typeof rv.rating === 'number' && (
                        <span style={{ color: '#B87D3B', fontWeight: 600 }}>★ {rv.rating}</span>
                      )}
                      {rv.relativeTime && <span>{rv.relativeTime}</span>}
                    </span>
                  </div>
                  <p className="mw-review-text">{rv.text}</p>
                </div>
              ))}
            </div>
          )}

          {/* Vertical scrollable list of nearby POIs so full place names are always readable */}
          {selectedPoint.nearby && selectedPoint.nearby.length > 1 && (
            <div className="map-nearby-wrap">
              <div className="map-nearby-label">
                附近候选地点（{selectedPoint.nearby.length}）· 可拖到左侧日程
              </div>
              <div className="map-nearby-list" role="listbox" aria-label="附近候选地点">
                {selectedPoint.nearby.map((p) => {
                  const isActive = p.title === selectedPoint.label
                  const catMeta = CATEGORY_META[p.category]
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation()
                        e.dataTransfer.effectAllowed = 'copy'
                        e.dataTransfer.setData('application/x-tb-place', JSON.stringify(p))
                      }}
                      className={`map-nearby-item ${isActive ? 'active' : ''}`}
                      onClick={() =>
                        setSelectedPoint((prev) =>
                          prev
                            ? {
                                ...prev,
                                lat: p.lat,
                                lng: p.lng,
                                label: p.title,
                                address: p.address || p.subtitle,
                                category: p.category,
                                rating: p.rating,
                              }
                            : prev,
                        )
                      }
                    >
                      <span className="map-nearby-name">{p.title}</span>
                      <span className="map-nearby-meta">
                        {p.rating && (
                          <span className="map-nearby-rating tabular-nums">
                            <Star size={10.5} fill="#D97843" /> {p.rating}
                          </span>
                        )}
                        <span
                          className={`badge ${catMeta.bgClass}`}
                          style={{ fontSize: 10, padding: '1px 6px', flexShrink: 0 }}
                        >
                          {catMeta.label}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary btn-sm"
              disabled={selectedPoint.loading}
              style={{ height: 32, fontSize: 12, padding: '0 12px' }}
              onClick={() =>
                handleAddPoint(
                  selectedPoint.lat,
                  selectedPoint.lng,
                  selectedPoint.label,
                  selectedPoint.address,
                  selectedPoint.category,
                  selectedPoint.rating,
                )
              }
            >
              <MapPinPlus size={13} /> 加入想去清单
            </button>
            <button
              className="btn btn-secondary btn-sm"
              style={{ height: 32, fontSize: 12, padding: '0 10px' }}
              onClick={() => {
                setOriginPt(selectedPoint)
                setSelectedPoint(null)
              }}
            >
              设为起点
            </button>
            <button
              className="btn btn-secondary btn-sm"
              style={{ height: 32, fontSize: 12, padding: '0 10px' }}
              onClick={() => {
                setDestPt(selectedPoint)
                setSelectedPoint(null)
              }}
            >
              设为终点
            </button>
            {onExploreAt && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ height: 32, fontSize: 12, padding: '0 10px' }}
                onClick={() => {
                  onExploreAt(selectedPoint.lat, selectedPoint.lng)
                  setSelectedPoint(null)
                }}
              >
                <Compass size={12.5} style={{ color: '#0284c7' }} /> 探索周边
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ height: 32, fontSize: 12, padding: '0 10px' }}
              onClick={() =>
                openStreetView(
                  selectedPoint.lat,
                  selectedPoint.lng,
                  selectedPoint.label || '街景预览',
                  selectedPoint.rawLat,
                  selectedPoint.rawLng,
                )
              }
            >
              <Eye size={13} /> 街景
            </button>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${selectedPoint.lat},${selectedPoint.lng}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-sm"
              style={{ height: 32, fontSize: 12, padding: '0 8px', color: 'var(--accent-terracotta)' }}
            >
              Google Maps <ExternalLink size={12} />
            </a>
          </div>
        </div>
        )
      })()}

      {/* Custom A → B route bar when both origin & destination are set */}
      {!compact && (originPt || destPt) && (
        <div
          style={{
            position: 'absolute',
            bottom: 58,
            right: 54,
            zIndex: 520,
            padding: '8px 12px',
            borderRadius: 'var(--radius-full)',
            background: 'rgba(31, 36, 33, 0.92)',
            color: '#FFFDF9',
            fontSize: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <Navigation size={13} style={{ color: '#E39782' }} />
          <span className="tabular-nums">
            {originPt && destPt && customRoute
              ? `临时路线 · ${customRoute.distanceKm} km · ${formatRouteDuration(customRoute.durationMin)}`
              : originPt
                ? '已设起点，点击地图再选终点'
                : '已设终点，点击地图再选起点'}
          </span>
          {originPt && destPt && (
            <a
              href={buildGoogleMapsDirectionsUrl(
                [
                  { id: 'a', dayIndex: 0, order: 0, title: 'A', category: 'sight', status: 'planned', lat: originPt.lat, lng: originPt.lng, startTime: '09:00', durationMinutes: 30 },
                  { id: 'b', dayIndex: 0, order: 1, title: 'B', category: 'sight', status: 'planned', lat: destPt.lat, lng: destPt.lng, startTime: '10:00', durationMinutes: 30 },
                ],
                travelMode,
              )}
              target="_blank"
              rel="noreferrer"
              style={{ color: '#F2C19E', fontWeight: 600, textDecoration: 'underline' }}
            >
              导航
            </a>
          )}
          <button
            onClick={() => {
              setOriginPt(null)
              setDestPt(null)
              setCustomRoute(null)
            }}
            style={{ color: 'rgba(255,255,255,0.75)', display: 'inline-flex' }}
            title="清除临时路线"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Right-click theme-aware context menu */}
      {!compact && contextMenu && (
        <div
          className="map-context-menu"
          role="menu"
          aria-label="地图操作菜单"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="map-context-coords tabular-nums">
            <span>
              {contextMenu.lat.toFixed(4)}, {contextMenu.lng.toFixed(4)}
            </span>
            <button
              type="button"
              className="map-context-close"
              onClick={() => setContextMenu(null)}
              aria-label="关闭菜单"
            >
              <X size={12} />
            </button>
          </div>
          <button
            type="button"
            role="menuitem"
            className="map-context-item"
            onClick={() => handleAddPoint(contextMenu.lat, contextMenu.lng)}
          >
            <MapPinPlus size={14} style={{ color: 'var(--accent-primary, var(--accent-terracotta))' }} />
            <span>在此处添加地点</span>
          </button>
          {onExploreAt && (
            <button
              type="button"
              role="menuitem"
              className="map-context-item"
              onClick={() => {
                onExploreAt(contextMenu.lat, contextMenu.lng)
                setContextMenu(null)
              }}
            >
              <Compass size={14} style={{ color: '#0284c7' }} />
              <span>在此处发现探索</span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="map-context-item"
            onClick={() => {
              openStreetView(contextMenu.lat, contextMenu.lng, '地图选点')
              setContextMenu(null)
            }}
          >
            <Eye size={14} style={{ color: '#0284c7' }} />
            <span>查看此处街景</span>
          </button>
          <div className="map-context-divider" />
          <button
            type="button"
            role="menuitem"
            className="map-context-item"
            onClick={() => {
              setOriginPt({ lat: contextMenu.lat, lng: contextMenu.lng, label: '起点' })
              setContextMenu(null)
            }}
          >
            <Flag size={14} style={{ color: '#10b981' }} />
            <span>设为路线起点</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="map-context-item"
            onClick={() => {
              setDestPt({ lat: contextMenu.lat, lng: contextMenu.lng, label: '终点' })
              setContextMenu(null)
            }}
          >
            <Navigation size={14} style={{ color: 'var(--accent-terracotta)' }} />
            <span>设为路线终点</span>
          </button>
          <div className="map-context-divider" />
          <button
            type="button"
            role="menuitem"
            className="map-context-item"
            onClick={() => {
              const txt = `${contextMenu.lat.toFixed(6)}, ${contextMenu.lng.toFixed(6)}`
              navigator.clipboard?.writeText(txt).catch(() => {})
              onCopyText?.(`已复制坐标：${txt}`)
              setContextMenu(null)
            }}
          >
            <Copy size={14} />
            <span>复制经纬度坐标</span>
          </button>
          <a
            role="menuitem"
            className="map-context-item"
            href={`https://www.google.com/maps/search/?api=1&query=${contextMenu.lat},${contextMenu.lng}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => setContextMenu(null)}
          >
            <ExternalLink size={14} />
            <span>在 Google Maps 打开</span>
          </a>
          {(originPt || destPt) && (
            <>
              <div className="map-context-divider" />
              <button
                type="button"
                role="menuitem"
                className="map-context-item danger"
                onClick={() => {
                  setOriginPt(null)
                  setDestPt(null)
                  setCustomRoute(null)
                  setContextMenu(null)
                }}
              >
                <Trash2 size={14} />
                <span>清除起终点路线</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Floating route detail card when clicking any route on the map */}
      {!compact && routePopover && onChangeTravelMode && (
        <div
          className="route-mode-popover expanded"
          style={{ left: routePopover.x, top: routePopover.y }}
          role="dialog"
          aria-label="路线详情与交通方式"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="route-mode-pop-head">
            <div style={{ minWidth: 0 }}>
              <div className="route-mode-pop-title">{routePopover.title}</div>
              <div className="route-mode-pop-sub tabular-nums">
                {TRAVEL_MODE_META[travelMode].label} · {routePopover.distanceKm.toFixed(1)} km ·{' '}
                {formatRouteDuration(routePopover.durationMin)}
              </div>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 24, height: 24, flexShrink: 0 }}
              onClick={() => setRoutePopover(null)}
              aria-label="关闭路线卡片"
            >
              <X size={13} />
            </button>
          </div>

          <div className="route-mode-grid">
            {(
              [
                { id: 'rail', label: '轨道', icon: TrainFront },
                { id: 'bus', label: '公交', icon: Bus },
                { id: 'driving', label: '自驾', icon: Car },
                { id: 'walking', label: '步行', icon: Footprints },
                { id: 'cycling', label: '骑行', icon: Bike },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const isActive = travelMode === id
              const meta = TRAVEL_MODE_META[id]
              return (
                <button
                  key={id}
                  type="button"
                  className={`route-mode-btn ${isActive ? 'active' : ''}`}
                  style={isActive ? { background: meta.color } : undefined}
                  onClick={() => {
                    onChangeTravelMode(id)
                    loadPopoverDetails(routePopover.waypoints, id, routePopover.title)
                  }}
                >
                  <Icon size={12.5} />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>

          <div className="route-options-wrap">
            {routePopover.loading ? (
              <div className="route-detail-empty">正在规划详细路线与换乘…</div>
            ) : routePopover.options.length === 0 ? (
              <div className="route-detail-empty">暂无详细路线数据</div>
            ) : (
              routePopover.options.map((opt) => {
                const isSelected = routePopover.selectedOptionId === opt.id
                return (
                  <div
                    key={opt.id}
                    className={`route-opt-card ${isSelected ? 'active' : ''}`}
                  >
                    <button
                      type="button"
                      className="route-opt-head"
                      onClick={() =>
                        setRoutePopover((prev) =>
                          prev
                            ? {
                                ...prev,
                                selectedOptionId: prev.selectedOptionId === opt.id ? null : opt.id,
                                distanceKm: opt.distanceKm,
                                durationMin: opt.durationMin,
                              }
                            : prev,
                        )
                      }
                    >
                      <div style={{ minWidth: 0, textAlign: 'left' }}>
                        <div className="route-opt-title">{opt.label}</div>
                        <div className="route-opt-summary">{opt.summary}</div>
                      </div>
                      <div className="route-opt-meta tabular-nums">
                        <span className="route-opt-dur">{formatRouteDuration(opt.durationMin)}</span>
                        <span className="route-opt-dist">{opt.distanceKm.toFixed(1)} km</span>
                      </div>
                    </button>

                    {isSelected && opt.steps.length > 0 && (
                      <div className="route-steps-list">
                        {opt.steps.map((st, idx) => (
                          <div key={idx} className="route-step-item">
                            <span
                              className="route-step-dot"
                              style={{
                                background:
                                  st.mode === 'rail' || st.mode === 'bus' || st.mode === 'transit'
                                    ? st.lineColor || (st.mode === 'bus' ? '#0F766E' : '#3A5F78')
                                    : st.mode === 'walk'
                                      ? '#2D5A4A'
                                      : '#64748B',
                              }}
                            />
                            <div className="route-step-body">
                              <div className="route-step-text">
                                {st.lineName && (
                                  <span
                                    className="route-line-badge"
                                    style={{ background: st.lineColor || (st.mode === 'bus' ? '#0F766E' : '#3A5F78') }}
                                  >
                                    {st.vehicleName ? `${st.vehicleName} ` : ''}
                                    {st.lineName}
                                  </span>
                                )}
                                <span>
                                  {st.headsign ? `往「${st.headsign}」· ` : ''}
                                  {st.instruction}
                                </span>
                              </div>
                              <div className="route-step-meta tabular-nums">
                                {st.departureStop && st.arrivalStop
                                  ? [
                                      `${st.departureTime ? `${st.departureTime} ` : ''}${st.departureStop} → ${st.arrivalTime ? `${st.arrivalTime} ` : ''}${st.arrivalStop}`,
                                      st.numStops ? `${st.numStops}站` : '',
                                      st.durationText,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')
                                  : [st.distanceText, st.durationText].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>

          <a
            href={buildGoogleMapsDirectionsUrl(routePopover.waypoints, travelMode)}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary btn-sm"
            style={{ width: '100%', justifyContent: 'center', height: 32, fontSize: 12 }}
          >
            在 Google Maps 查看实时导航 / 换乘 <ExternalLink size={12} />
          </a>
        </div>
      )}

      {/* Floating Street View Mini-Window (Picture-in-Picture) */}
      {!compact && streetViewTarget && (() => {
        const heading = streetViewTarget.mode === 'road' ? streetViewTarget.heading : 0
        const externalUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${streetViewTarget.lat},${streetViewTarget.lng}&heading=${heading}&pitch=0`
        const hasDistinctRoad =
          streetViewTarget.roadLat !== undefined && streetViewTarget.roadLng !== undefined
        return (
          <div
            className={`streetview-pip ${streetViewExpanded ? 'expanded' : ''}`}
            role="dialog"
            aria-label={`街景：${streetViewTarget.title}`}
          >
            <div className="streetview-pip-head">
              <span className="streetview-pip-title">
                <Eye size={13} style={{ color: 'var(--accent-terracotta)', flexShrink: 0 }} />
                <span>
                  {streetViewTarget.title}
                  {streetViewTarget.mode === 'road' && streetViewTarget.roadName
                    ? ` · ${streetViewTarget.roadName}`
                    : ''}
                </span>
              </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                {hasDistinctRoad && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
                    onClick={() =>
                      setStreetViewTarget((prev) => {
                        if (!prev || prev.roadLat === undefined || prev.roadLng === undefined) return prev
                        const nextMode = prev.mode === 'road' ? 'exact' : 'road'
                        return {
                          ...prev,
                          mode: nextMode,
                          lat: nextMode === 'road' ? prev.roadLat : prev.origLat,
                          lng: nextMode === 'road' ? prev.roadLng : prev.origLng,
                        }
                      })
                    }
                    title={streetViewTarget.mode === 'road' ? '切换到原始地点坐标（可能为室内）' : '切回附近道路街景'}
                  >
                    {streetViewTarget.mode === 'road' ? '路边' : '原点'}
                  </button>
                )}
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  title="在 Google Maps 中打开全景街景"
                  aria-label="在 Google Maps 打开街景"
                >
                  <ExternalLink size={13} />
                </a>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  onClick={() => setStreetViewExpanded((v) => !v)}
                  title={streetViewExpanded ? '还原小窗' : '放大街景'}
                  aria-label={streetViewExpanded ? '还原小窗' : '放大街景'}
                >
                  {streetViewExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  onClick={() => {
                    setStreetViewTarget(null)
                    setStreetViewExpanded(false)
                  }}
                  aria-label="关闭街景"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
            {streetViewTarget.snapping ? (
              <div
                className="streetview-pip-frame"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12.5,
                  color: 'var(--ink-secondary)',
                  background: 'var(--bg-canvas)',
                }}
              >
                正在定位附近道路街景…
              </div>
            ) : (
              <StreetViewPane
                lat={streetViewTarget.lat}
                lng={streetViewTarget.lng}
                heading={heading}
                mode={streetViewTarget.mode}
                title={streetViewTarget.title}
                className="streetview-pip-frame"
                onPositionChange={handleSvPositionChange}
                onHeadingChange={handleSvHeadingChange}
              />
            )}
          </div>
        )
      })()}
    </div>
  )
}
