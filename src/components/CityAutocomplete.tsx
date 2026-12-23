import { useEffect, useRef, useState } from 'react'
import { Loader2, MapPin, X } from 'lucide-react'
import { searchGeocodeNominatim } from '../utils/explore'

export interface CityMatch {
  title: string
  subtitle: string
  lat: number
  lng: number
  bounds?: [[number, number], [number, number]]
}

interface CityAutocompleteProps {
  value: string
  onChange: (value: string) => void
  onSelect?: (match: CityMatch) => void
  placeholder?: string
  ariaLabel?: string
  inputStyle?: React.CSSProperties
  id?: string
}

export function CityAutocomplete({
  value,
  onChange,
  onSelect,
  placeholder = '输入城市或地区，如：北海道、巴黎…',
  ariaLabel = '选择城市或地区',
  inputStyle,
  id,
}: CityAutocompleteProps) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState<CityMatch[]>([])
  const [activeIdx, setActiveIdx] = useState(-1)
  const wrapRef = useRef<HTMLDivElement>(null)
  const skipNextFetchRef = useRef(false)
  const reqIdRef = useRef(0)

  // Close on outside click/tap
  useEffect(() => {
    function handleOutside(e: MouseEvent | TouchEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('touchstart', handleOutside)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('touchstart', handleOutside)
    }
  }, [])

  // Debounced live city/region lookup
  useEffect(() => {
    const q = value.trim()
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false
      return
    }
    if (!q || !open) {
      setItems([])
      setLoading(false)
      return
    }

    const reqId = ++reqIdRef.current
    setLoading(true)
    const timer = setTimeout(async () => {
      try {
        const res = await searchGeocodeNominatim(q)
        if (reqId !== reqIdRef.current) return
        // Deduplicate by title + rough coordinate
        const seen = new Set<string>()
        const unique: CityMatch[] = []
        for (const r of res) {
          const key = `${r.title}|${r.lat.toFixed(1)}|${r.lng.toFixed(1)}`
          if (seen.has(key)) continue
          seen.add(key)
          unique.push({
            title: r.title,
            subtitle: r.subtitle,
            lat: r.lat,
            lng: r.lng,
            bounds: r.bounds,
          })
        }
        setItems(unique.slice(0, 6))
        setActiveIdx(-1)
      } finally {
        if (reqId === reqIdRef.current) setLoading(false)
      }
    }, 260)

    return () => clearTimeout(timer)
  }, [value, open])

  function choose(match: CityMatch) {
    skipNextFetchRef.current = true
    onChange(match.title)
    onSelect?.(match)
    setItems([])
    setOpen(false)
    setActiveIdx(-1)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || items.length === 0) {
      if (e.key === 'Escape') setOpen(false)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => (i + 1) % items.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => (i <= 0 ? items.length - 1 : i - 1))
    } else if (e.key === 'Enter' && activeIdx >= 0) {
      e.preventDefault()
      choose(items[activeIdx])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div ref={wrapRef} className="city-ac">
      <div style={{ position: 'relative' }}>
        <MapPin
          size={14}
          className="city-ac-icon"
          style={{ color: value.trim() ? 'var(--accent-terracotta)' : 'var(--ink-muted)' }}
        />
        <input
          id={id}
          type="text"
          className="input"
          autoComplete="off"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value)
            setOpen(true)
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={ariaLabel}
          style={{ paddingLeft: 30, paddingRight: value ? 30 : 12, ...inputStyle }}
        />
        {loading ? (
          <Loader2 size={13} className="city-ac-right spin" />
        ) : value ? (
          <button
            type="button"
            className="city-ac-clear"
            aria-label="清空"
            onClick={() => {
              onChange('')
              setItems([])
              setOpen(true)
            }}
          >
            <X size={13} />
          </button>
        ) : null}
      </div>

      {open && value.trim().length > 0 && (items.length > 0 || loading) && (
        <div className="city-ac-menu" role="listbox">
          {loading && items.length === 0 ? (
            <div className="city-ac-empty">正在匹配城市…</div>
          ) : (
            items.map((item, idx) => (
              <button
                key={`${item.title}-${item.lat}-${item.lng}`}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                className={`city-ac-item ${idx === activeIdx ? 'active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(item)
                }}
              >
                <MapPin size={14} style={{ color: 'var(--accent-terracotta)', flexShrink: 0, marginTop: 2 }} />
                <div style={{ minWidth: 0 }}>
                  <div className="city-ac-title">{item.title}</div>
                  {item.subtitle && <div className="city-ac-sub">{item.subtitle}</div>}
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
