import { loadGoogleMapsApiKey } from './googleMapsApi'

let loaderPromise: Promise<any> | null = null

/**
 * Dynamically load the official Google Maps JavaScript API once per page session
 * using the official `callback=` parameter so `StreetViewPanorama` and
 * `StreetViewService` are guaranteed ready before we instantiate them.
 */
export function loadGoogleMapsJs(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'))
  }
  const w = window as any
  if (w.google?.maps?.StreetViewPanorama && w.google?.maps?.StreetViewService) {
    return Promise.resolve(w.google.maps)
  }
  if (loaderPromise) return loaderPromise

  const apiKey = loadGoogleMapsApiKey()
  if (!apiKey) {
    return Promise.reject(new Error('VITE_GOOGLE_MAPS_API_KEY is not configured'))
  }

  loaderPromise = new Promise((resolve, reject) => {
    const cbName = '__tbGmapsReady'
    w[cbName] = () => {
      const gm = w.google?.maps
      if (gm?.StreetViewPanorama) {
        resolve(gm)
      } else if (typeof gm?.importLibrary === 'function') {
        gm.importLibrary('streetView')
          .then(() => resolve(w.google.maps))
          .catch((e: unknown) => {
            loaderPromise = null
            reject(e)
          })
      } else {
        loaderPromise = null
        reject(new Error('Google Maps JS API initialized without StreetViewPanorama'))
      }
    }

    const existing = document.querySelector('script[data-tb-gmaps-js="1"]') as HTMLScriptElement | null
    if (existing) {
      existing.addEventListener('error', () => {
        loaderPromise = null
        reject(new Error('Failed to load Google Maps JS API'))
      })
      return
    }

    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async&callback=${cbName}`
    script.async = true
    script.defer = true
    script.dataset.tbGmapsJs = '1'
    script.onerror = () => {
      loaderPromise = null
      reject(new Error('Failed to load Google Maps JS API'))
    }
    document.head.appendChild(script)
  })

  return loaderPromise
}
