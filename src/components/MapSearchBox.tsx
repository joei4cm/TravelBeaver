import { useState } from 'react'
import { MapPin, Search, Star, X } from 'lucide-react'
import type { ExplorePlace } from '../types/travel'
import { CATEGORY_META } from '../utils/format'
import { searchGeocodeNominatim } from '../utils/explore'
import { loadGoogleMapsApiKey, searchGooglePlacesLive } from '../utils/googleMapsApi'

interface MapSearchBoxProps {
  centerLat: number
  centerLng: number
  placeholder?: string
  onPickPlace: (place: ExplorePlace) => void
  onJumpToPlace?: (place: ExplorePlace) => void
}

export function MapSearchBox({
  centerLat,
  centerLng,
  placeholder = '在地图上搜索地点，回车跳转，右键添加…',
  onPickPlace,
  onJumpToPlace,
}: MapSearchBoxProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ExplorePlace[]>([])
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

    const gKey = loadGoogleMapsApiKey()
    if (gKey) {
      const gPlaces = await searchGooglePlacesLive(q, centerLat, centerLng, gKey)
      if (gPlaces.length) {
        setResults(gPlaces)
        onJumpToPlace?.(gPlaces[0])
        setLoading(false)
        return
      }
    }

    const hits = await searchGeocodeNominatim(q)
    setLoading(false)
    if (hits.length) {
      const mapped: ExplorePlace[] = hits.map((h, i) => ({
        id: `geo-${Date.now()}-${i}`,
        title: h.title,
        subtitle: h.subtitle,
        category: 'sight',
        lat: h.lat,
        lng: h.lng,
        address: h.subtitle,
        audiences: ['solo', 'couple'],
        notes: h.subtitle ? `地址：${h.subtitle}` : '来自实时地图搜索',
        source: 'osm_live',
      }))
      setResults(mapped)
      onJumpToPlace?.(mapped[0])
    } else {
      setResults([])
      setHint('未找到匹配地点')
    }
  }

  return (
    <div
      style={{
        position: 'absolute',
        top: 58,
        left: 14,
        right: 14,
        maxWidth: 360,
        zIndex: 510,
      }}
    >
      <form
        onSubmit={handleSearch}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '4px 6px 4px 12px',
          borderRadius: 'var(--radius-full)',
          background: 'rgba(255, 253, 249, 0.96)',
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
          {loading ? '…' : '搜索'}
        </button>
      </form>

      {open && (results.length > 0 || hint) && (
        <div
          style={{
            marginTop: 6,
            maxHeight: 240,
            overflowY: 'auto',
            borderRadius: 'var(--radius-md)',
            background: 'rgba(255, 253, 249, 0.98)',
            backdropFilter: 'blur(12px)',
            border: '1px solid var(--border-default)',
            boxShadow: 'var(--shadow-lg)',
            padding: 6,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {hint && (
            <div style={{ padding: '8px 10px', fontSize: 12, color: 'var(--ink-muted)' }}>
              {hint}
            </div>
          )}
          {results.map((place) => (
            <button
              key={place.id}
              type="button"
              onClick={() => {
                onPickPlace(place)
                setOpen(false)
                setResults([])
                setQuery('')
              }}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                transition: 'background-color 140ms ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'var(--bg-canvas)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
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
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
