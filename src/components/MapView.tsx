import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { TravelStop } from '../types/travel'
import { CATEGORY_META, getDayColor } from '../utils/format'

interface MapViewProps {
  stops: TravelStop[]
  activeDay: number | 'all'
  selectedStopId: string | null
  onSelectStop: (stopId: string) => void
  compact?: boolean
}

export function MapView({
  stops,
  activeDay,
  selectedStopId,
  onSelectStop,
  compact = false,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerGroupRef = useRef<L.LayerGroup | null>(null)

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

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map)

    layerGroupRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      layerGroupRef.current = null
    }
  }, [compact])

  useEffect(() => {
    const map = mapRef.current
    const group = layerGroupRef.current
    if (!map || !group) return

    group.clearLayers()

    const visibleStops =
      activeDay === 'all'
        ? stops
        : stops.filter((s) => s.dayIndex === activeDay)

    if (!visibleStops.length) return

    // Group by day to draw crisp route polylines
    const byDay = new Map<number, TravelStop[]>()
    visibleStops.forEach((s) => {
      const list = byDay.get(s.dayIndex) || []
      list.push(s)
      byDay.set(s.dayIndex, list)
    })

    const allLatLngs: L.LatLngExpression[] = []

    byDay.forEach((dayStops, dayIdx) => {
      const sorted = [...dayStops].sort((a, b) => a.order - b.order)
      const color = getDayColor(dayIdx)
      const coords = sorted.map((s) => [s.lat, s.lng] as L.LatLngExpression)
      if (coords.length >= 2) {
        L.polyline(coords, {
          color,
          weight: compact ? 2.5 : 3.2,
          opacity: 0.72,
          dashArray: '6 7',
        }).addTo(group)
      }

      sorted.forEach((stop, idx) => {
        allLatLngs.push([stop.lat, stop.lng])
        const isSelected = stop.id === selectedStopId
        const icon = L.divIcon({
          className: '',
          html: `<div class="tb-marker ${isSelected ? 'selected' : ''}" style="background:${color}"><span>${idx + 1}</span></div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 29],
          popupAnchor: [0, -28],
        })

        const marker = L.marker([stop.lat, stop.lng], { icon }).addTo(group)
        if (!compact) {
          marker.bindPopup(
            `<div style="min-width:170px">
              <div style="font-size:11px;font-weight:600;color:${color};margin-bottom:2px">Day ${stop.dayIndex + 1} · ${stop.startTime} · ${CATEGORY_META[stop.category].label}</div>
              <div style="font-size:14px;font-weight:600;color:#1f2421;margin-bottom:4px">${stop.title}</div>
              ${stop.notes ? `<div style="font-size:12px;color:#535954;line-height:1.4">${stop.notes}</div>` : ''}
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
          duration: 0.55,
        })
        return
      }
    }

    if (allLatLngs.length === 1) {
      map.setView(allLatLngs[0], 13)
    } else if (allLatLngs.length > 1) {
      map.fitBounds(L.latLngBounds(allLatLngs), {
        padding: compact ? [24, 24] : [52, 52],
        maxZoom: 15,
      })
    }
  }, [stops, activeDay, selectedStopId, onSelectStop, compact])

  return <div ref={containerRef} className="map-container" />
}
