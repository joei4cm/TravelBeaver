import { loadGoogleMapsApiKey } from './googleMapsApi'

let loaderPromise: Promise<any> | null = null

/**
 * Dynamically load the official Google Maps JavaScript API once per page session
 * so we can mount interactive google.maps.StreetViewPanorama with real-time
 * position_changed & pov_changed events (synced back to our Leaflet map).
 */
export function loadGoogleMapsJs(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'))
  }
  const w = window as any
  if (w.google?.maps?.StreetViewPanorama) {
    return Promise.resolve(w.google.maps)
  }
  if (loaderPromise) return loaderPromise

  const apiKey = loadGoogleMapsApiKey()
  if (!apiKey) {
    return Promise.reject(new Error('VITE_GOOGLE_MAPS_API_KEY is not configured'))
  }

  loaderPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-tb-gmaps-js="1"]') as HTMLScriptElement | null
    if (existing) {
      existing.addEventListener('load', () => resolve((window as any).google?.maps))
      existing.addEventListener('error', () => {
        loaderPromise = null
        reject(new Error('Failed to load Google Maps JS API'))
      })
      return
    }

    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&libraries=streetView`
    script.async = true
    script.defer = true
    script.dataset.tbGmapsJs = '1'
    script.onload = () => {
      const gm = (window as any).google?.maps
      if (gm) resolve(gm)
      else {
        loaderPromise = null
        reject(new Error('Google Maps JS API initialized without maps object'))
      }
    }
    script.onerror = () => {
      loaderPromise = null
      reject(new Error('Failed to load Google Maps JS API'))
    }
    document.head.appendChild(script)
  })

  return loaderPromise
}
