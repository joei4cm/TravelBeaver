import { useState } from 'react'
import { MapPin, Plus, Search, Star, X } from 'lucide-react'
import type { ExplorePlace } from '../types/travel'
import { CATEGORY_META } from '../utils/format'
import { searchGeocodeNominatim } from '../utils/explore'
import { loadGoogleMapsApiKey, searchGooglePlacesLive } from '../utils/googleMapsApi'

export interface MapSearchJumpTarget {
  lat: number
  lng: number
  label?: string
  zoom?: number
  bounds?: [[number, number], [number, number]]
}

interface MapSearchBoxProps {
  centerLat: number
  centerLng: number
  placeholder?: string
  onPickPlace: (place: ExplorePlace) => void
  onJumpToPlace?: (target: MapSearchJumpTarget) => void
}

type SearchResultItem = ExplorePlace & {
  bounds?: [[number, number], [number, number]]
}

export function MapSearchBox({
  centerLat,
  centerLng,
  placeholder = '搜索区域或地点回车跳转地图…',
  onPickPlace,
  onJumpToPlace,
}: MapSearchBoxProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResultItem[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [hint, setHint] = useState('')

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    setLoading(true)
    setOpen(true)
    setHint('')

    // First try Nominatim when user searches broad regions/cities/places (gives real bounding box!)
    const hits = await searchGeocodeNominatim(q)
    if (hits.length > 0) {
      const mapped: SearchResultItem[] = hits.map((h, i) => ({
        id: `geo-${Date.now()}-${i}`,
        title: h.title,
        subtitle: h.subtitle,
        category: 'sight',
        lat: h.lat,
        lng: h.lng,
        address: h.subtitle,
        bounds: h.bounds,
        audiences: ['solo', 'couple'],
        notes: h.subtitle ? `地址：${h.subtitle}` : '来自实时地图搜索',
        source: 'osm_live',
      }))
      setResults(mapped)
      onJumpToPlace?.({
        lat: mapped[0].lat,
        lng: mapped[0].lng,
        label: mapped[0].title,
        bounds: mapped[0].bounds,
        zoom: mapped[0].bounds ? undefined : 13,
      })
      setLoading(false)
      return
    }

    // Fallback: Google Places API (New) if configured
    const gKey = loadGoogleMapsApiKey()
    if (gKey) {
      const gPlaces = await searchGooglePlacesLive(q, centerLat, centerLng, gKey)
      if (gPlaces.length) {
        setResults(gPlaces)
        onJumpToPlace?.({
          lat: gPlaces[0].lat,
          lng: gPlaces[0].lng,
          label: gPlaces[0].title,
          zoom: 14,
        })
        setLoading(false)
        return
      }
    }

    setLoading(false)
    setResults([])
    setHint('未找到匹配区域或地点')
  }

  return (
    <div className="map-search-box">
      <form
        className="map-search-form"
        onSubmit={handleSearch}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '4px 6px 4px 12px',
          borderRadius: 'var(--radius-full)',
          background: 'var(--bg-surface-elevated)',
          backdropFilter: 'blur(12px)',
          border: '1px solid var(--border-default)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <Search size={14} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
        <input
          id="map-inline-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          style={{
            flex: 1,
            border: 'none',
            background: 'transparent',
            outline: 'none',
            fontSize: 12.5,
            minWidth: 0,
            color: 'var(--ink-primary)',
          }}
        />
        {(query || open) && (
          <button
            type="button"
            className="icon-btn"
            style={{ width: 24, height: 24 }}
            onClick={() => {
              setQuery('')
              setResults([])
              setOpen(false)
              setHint('')
            }}
            aria-label="Clear search"
          >
            <X size={13} />
          </button>
        )}
        <button
          id="btn-map-inline-search"
          type="submit"
          className="btn btn-primary btn-sm"
          style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
          disabled={loading}
        >
          {loading ? '…' : '定位'}
        </button>
      </form>

      {open && (results.length > 0 || hint) && (
        <div
          className="map-search-dropdown"
          style={{
            marginTop: 6,
            maxHeight: 240,
            overflowY: 'auto',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-surface-elevated)',
            backdropFilter: 'blur(12px)',
            border: '1px solid var(--border-default)',
            boxShadow: 'var(--shadow-lg)',
            padding: 6,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {hint ? (
            <div style={{ padding: '8px 10px', fontSize: 12, color: 'var(--ink-muted)' }}>
              {hint}
            </div>
          ) : (
            <div style={{ padding: '2px 8px 4px', fontSize: 11, color: 'var(--ink-muted)' }}>
              点击仅跳转浏览地图；如需加入行程请点右侧「+」
            </div>
          )}
          {results.map((place) => (
            <div
              key={place.id}
              style={{
                width: '100%',
                padding: '7px 8px',
                borderRadius: 'var(--radius-sm)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                cursor: 'pointer',
              }}
              onClick={() => {
                onJumpToPlace?.({
                  lat: place.lat,
                  lng: place.lng,
                  label: place.title,
                  bounds: place.bounds,
                  zoom: place.bounds ? undefined : 14,
                })
                setOpen(false)
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'var(--bg-canvas)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0, flex: 1 }}>
                <MapPin
                  size={14}
                  style={{ color: 'var(--accent-terracotta)', flexShrink: 0, marginTop: 2 }}
                />
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: 12.5,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {place.title}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--ink-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {place.address || place.subtitle || `${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                {place.rating && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 11, color: '#B87D3B', fontWeight: 600 }}>
                    <Star size={10.5} fill="#B87D3B" /> {place.rating}
                  </span>
                )}
                <span className={`badge ${CATEGORY_META[place.category].bgClass}`} style={{ fontSize: 10 }}>
                  {CATEGORY_META[place.category].label}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  style={{
                    width: 24,
                    height: 24,
                    background: 'var(--accent-terracotta-soft)',
                    color: 'var(--accent-terracotta)',
                  }}
                  title="直接加入当前日程"
                  onClick={(e) => {
                    e.stopPropagation()
                    onPickPlace(place)
                    setOpen(false)
                  }}
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
