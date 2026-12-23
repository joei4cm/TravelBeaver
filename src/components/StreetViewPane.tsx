import { useEffect, useRef, useState } from 'react'
import { loadGoogleMapsJs } from '../utils/googleMapsLoader'

interface StreetViewPaneProps {
  lat: number
  lng: number
  heading: number
  mode: 'road' | 'exact'
  title: string
  className?: string
  onPositionChange?: (lat: number, lng: number) => void
  onHeadingChange?: (heading: number) => void
}

/**
 * Interactive Google Street View panorama backed by Maps JavaScript API.
 * Emits real-time position & heading updates so the Leaflet map marker and
 * directional view cone move in sync as the user walks/pans down the street.
 * Automatically falls back to the keyless svembed iframe if the SDK fails to
 * mount DOM elements or rejects auth — never leaves a blank box.
 */
export function StreetViewPane({
  lat,
  lng,
  heading,
  mode,
  title,
  className,
  onPositionChange,
  onHeadingChange,
}: StreetViewPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const panoRef = useRef<any>(null)
  const svcRef = useRef<any>(null)
  const gmRef = useRef<any>(null)
  const rafRef = useRef<number | null>(null)
  const posCbRef = useRef(onPositionChange)
  const headCbRef = useRef(onHeadingChange)
  const lastTargetRef = useRef<string>('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'no_pano' | 'fallback'>('loading')

  useEffect(() => {
    posCbRef.current = onPositionChange
    headCbRef.current = onHeadingChange
  }, [onPositionChange, onHeadingChange])

  // Load Google Maps JS API and initialize StreetViewPanorama once
  useEffect(() => {
    let cancelled = false
    const prevAuthFail = (window as any).gm_authFailure
    ;(window as any).gm_authFailure = () => {
      if (!cancelled) setStatus('fallback')
      if (typeof prevAuthFail === 'function') prevAuthFail()
    }

    let domCheckTimer: number | null = null

    loadGoogleMapsJs()
      .then((gm) => {
        if (cancelled || !containerRef.current) return
        gmRef.current = gm
        svcRef.current = new gm.StreetViewService()
        const pano = new gm.StreetViewPanorama(containerRef.current, {
          position: { lat, lng },
          pov: { heading: heading || 0, pitch: 0 },
          zoom: 0,
          addressControl: true,
          linksControl: true,
          panControl: true,
          zoomControl: true,
          fullscreenControl: false,
          enableCloseButton: false,
          motionTracking: false,
          motionTrackingControl: false,
          visible: true,
        })
        panoRef.current = pano

        pano.addListener('position_changed', () => {
          const p = pano.getPosition()
          if (!p) return
          const nLat = p.lat()
          const nLng = p.lng()
          if (Number.isFinite(nLat) && Number.isFinite(nLng)) {
            posCbRef.current?.(nLat, nLng)
          }
        })

        pano.addListener('pov_changed', () => {
          if (rafRef.current !== null) return
          rafRef.current = window.requestAnimationFrame(() => {
            rafRef.current = null
            const pov = pano.getPov()
            if (pov && Number.isFinite(pov.heading)) {
              const norm = ((pov.heading % 360) + 360) % 360
              headCbRef.current?.(norm)
            }
          })
        })

        setStatus('ready')
        window.setTimeout(() => {
          try {
            gm.event?.trigger(pano, 'resize')
          } catch {
            // ignore
          }
        }, 100)

        // Health check: if Google Maps JS failed to render any DOM nodes inside
        // the panorama container (e.g. blocked key/library), fall back to svembed.
        domCheckTimer = window.setTimeout(() => {
          if (cancelled) return
          const el = containerRef.current
          if (!el || el.childElementCount === 0) {
            setStatus('fallback')
          }
        }, 2200)
      })
      .catch(() => {
        if (!cancelled) setStatus('fallback')
      })

    const safetyTimer = window.setTimeout(() => {
      if (!cancelled && !panoRef.current) {
        setStatus('fallback')
      }
    }, 5000)

    return () => {
      cancelled = true
      window.clearTimeout(safetyTimer)
      if (domCheckTimer !== null) window.clearTimeout(domCheckTimer)
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      if ((window as any).gm_authFailure !== prevAuthFail) {
        ;(window as any).gm_authFailure = prevAuthFail
      }
      panoRef.current = null
      svcRef.current = null
    }
  }, [])

  // Query best matching panorama whenever target coordinates or mode change
  useEffect(() => {
    const gm = gmRef.current
    const pano = panoRef.current
    const svc = svcRef.current
    if (!gm || !pano || !svc || status === 'fallback') return

    const key = `${mode}:${lat.toFixed(6)},${lng.toFixed(6)}`
    if (lastTargetRef.current === key) return
    lastTargetRef.current = key

    const tryQuery = (useOutdoor: boolean, radius: number, allowRetry: boolean) => {
      svc.getPanorama(
        {
          location: { lat, lng },
          radius,
          preference: gm.StreetViewPreference?.NEAREST || 'nearest',
          source: useOutdoor
            ? gm.StreetViewSource?.OUTDOOR || 'outdoor'
            : gm.StreetViewSource?.DEFAULT || 'default',
        },
        (data: any, svcStatus: string) => {
          if (lastTargetRef.current !== key) return
          if (svcStatus === 'OK' && data?.location?.latLng) {
            const pLat = data.location.latLng.lat()
            const pLng = data.location.latLng.lng()
            pano.setVisible(true)
            pano.setPano(data.location.pano)
            pano.setPov({ heading: heading || 0, pitch: 0 })
            setStatus('ready')
            posCbRef.current?.(pLat, pLng)
            try {
              gm.event?.trigger(pano, 'resize')
            } catch {
              // ignore
            }
          } else if (allowRetry) {
            if (useOutdoor && radius < 150) {
              tryQuery(true, 180, true)
            } else {
              tryQuery(false, 120, false)
            }
          } else {
            setStatus('no_pano')
          }
        },
      )
    }

    tryQuery(mode === 'road', mode === 'road' ? 80 : 120, true)
  }, [lat, lng, heading, mode, status])

  if (status === 'fallback') {
    const embedUrl = `https://maps.google.com/maps?q=&layer=c&cbll=${lat},${lng}&cbp=11,${heading || 0},0,0,0&output=svembed`
    return (
      <iframe
        key={`fb-${mode}-${lat.toFixed(6)},${lng.toFixed(6)}`}
        src={embedUrl}
        title={`街景预览 ${title}`}
        className={className}
        loading="lazy"
        allowFullScreen
        referrerPolicy="no-referrer-when-downgrade"
      />
    )
  }

  return (
    <div className={className} style={{ position: 'relative', minHeight: 0, background: 'var(--bg-canvas)' }}>
      <div
        ref={containerRef}
        style={{ position: 'absolute', inset: 0 }}
        aria-label={`街景预览 ${title}`}
      />
      {status === 'loading' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 12.5,
            color: 'var(--ink-secondary)',
            background: 'var(--bg-canvas)',
            pointerEvents: 'none',
          }}
        >
          正在加载互动街景…
        </div>
      )}
      {status === 'no_pano' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: 16,
            textAlign: 'center',
            fontSize: 12.5,
            color: 'var(--ink-secondary)',
            background: 'var(--bg-canvas)',
          }}
        >
          <span>该位置附近暂无 Google 街景</span>
          <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
            请点击附近道路或切换「原点」重试
          </span>
        </div>
      )}
    </div>
  )
}
