import type { AudienceTag, ExplorePlace, PlaceCategory } from '../types/travel'
import { haversineKm } from './format'

const KEY_GMAPS_API = 'travelbeaver_gmaps_api_key'

export function loadGoogleMapsApiKey(): string {
  const envKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || ''
  try {
    return localStorage.getItem(KEY_GMAPS_API)?.trim() || envKey
  } catch {
    return envKey
  }
}

export function saveGoogleMapsApiKey(key: string): void {
  if (!key.trim()) localStorage.removeItem(KEY_GMAPS_API)
  else localStorage.setItem(KEY_GMAPS_API, key.trim())
}

function mapGoogleTypesToCategory(types: string[] = []): PlaceCategory {
  if (types.some((t) => /museum|art_gallery/.test(t))) return 'museum'
  if (types.some((t) => /cafe|coffee_shop|tea_house|bakery/.test(t))) return 'cafe'
  if (types.some((t) => /restaurant|bar|food|meal|bistro|ramen/.test(t))) return 'food'
  if (types.some((t) => /park|natural_feature|beach|campground|garden/.test(t))) return 'nature'
  if (types.some((t) => /lodging|hotel|resort|inn|hostel/.test(t))) return 'stay'
  if (types.some((t) => /shopping_mall|store|book_store|clothing|department_store|market/.test(t))) return 'shop'
  if (types.some((t) => /transit_station|train_station|subway_station|airport|bus_station|ferry_terminal/.test(t))) return 'transit'
  return 'sight'
}

function guessAudiencesFromTypes(types: string[] = [], rating?: number): AudienceTag[] {
  const tags: AudienceTag[] = []
  if (types.some((t) => /restaurant|cafe|bakery|food/.test(t))) tags.push('foodie', 'solo')
  if (types.some((t) => /amusement|zoo|aquarium|museum|park/.test(t))) tags.push('family', 'senior')
  if (types.some((t) => /tourist_attraction|point_of_interest|art_gallery/.test(t))) tags.push('photo', 'couple')
  if ((rating || 0) >= 4.6 && !tags.includes('couple')) tags.push('couple')
  return tags.length ? tags : ['solo', 'couple']
}

/**
 * Live Google Places API (New) text search for restaurants, attractions, routes & fun recommendations.
 * Uses the user's configured Google Maps API Key (supports VITE_GOOGLE_MAPS_API_KEY or Settings).
 */
export async function searchGooglePlacesLive(
  query: string,
  centerLat?: number,
  centerLng?: number,
  apiKey?: string,
  biasRadius = 35000,
): Promise<ExplorePlace[]> {
  const key = apiKey || loadGoogleMapsApiKey()
  if (!key) return []

  const bodyPayload: Record<string, unknown> = {
    textQuery: query,
    languageCode: 'zh-CN',
    maxResultCount: 15,
  }
  if (typeof centerLat === 'number' && typeof centerLng === 'number' && biasRadius > 0) {
    bodyPayload.locationBias = {
      circle: {
        center: { latitude: centerLat, longitude: centerLng },
        radius: biasRadius,
      },
    }
  }

  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.types,places.editorialSummary,places.googleMapsUri,places.currentOpeningHours.openNow,places.priceLevel,places.reviews',
      },
      body: JSON.stringify(bodyPayload),
    })
    if (!res.ok) return []
    const data = await res.json()
    const places = Array.isArray(data?.places) ? data.places : []
    const formatPrice = (lvl?: string): string | undefined => {
      switch (lvl) {
        case 'PRICE_LEVEL_FREE':
          return '免费'
        case 'PRICE_LEVEL_INEXPENSIVE':
          return '$'
        case 'PRICE_LEVEL_MODERATE':
          return '$$'
        case 'PRICE_LEVEL_EXPENSIVE':
          return '$$$'
        case 'PRICE_LEVEL_VERY_EXPENSIVE':
          return '$$$$'
        default:
          return undefined
      }
    }
    return places
      .filter((p: { location?: { latitude: number; longitude: number } }) => p.location)
      .map(
        (p: {
          id: string
          displayName?: { text: string }
          formattedAddress?: string
          location: { latitude: number; longitude: number }
          rating?: number
          userRatingCount?: number
          types?: string[]
          editorialSummary?: { text: string }
          googleMapsUri?: string
          currentOpeningHours?: { openNow?: boolean }
          priceLevel?: string
          reviews?: {
            authorAttribution?: { displayName?: string }
            rating?: number
            relativePublishTimeDescription?: string
            text?: { text?: string }
            originalText?: { text?: string }
          }[]
        }) => {
          const cat = mapGoogleTypesToCategory(p.types)
          const dist =
            typeof centerLat === 'number' && typeof centerLng === 'number'
              ? Math.round(
                  haversineKm(centerLat, centerLng, p.location.latitude, p.location.longitude) * 10,
                ) / 10
              : undefined
          const mappedReviews = Array.isArray(p.reviews)
            ? p.reviews
                .map((rv) => ({
                  author: rv.authorAttribution?.displayName || 'Google 用户',
                  rating: typeof rv.rating === 'number' ? rv.rating : undefined,
                  relativeTime: rv.relativePublishTimeDescription || undefined,
                  text: (rv.text?.text || rv.originalText?.text || '').trim(),
                }))
                .filter((rv) => rv.text.length > 0)
                .slice(0, 5)
            : undefined
          return {
            id: `gplace-${p.id}`,
            title: p.displayName?.text || 'Google 推荐地点',
            subtitle: p.editorialSummary?.text || p.formattedAddress || '来自 Google Places API 实时推荐',
            category: cat,
            lat: p.location.latitude,
            lng: p.location.longitude,
            address: p.formattedAddress,
            rating: p.rating,
            userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
            editorialSummary: p.editorialSummary?.text || undefined,
            reviews: mappedReviews && mappedReviews.length > 0 ? mappedReviews : undefined,
            openNow: typeof p.currentOpeningHours?.openNow === 'boolean' ? p.currentOpeningHours.openNow : undefined,
            priceLevel: formatPrice(p.priceLevel),
            googleMapsUri: p.googleMapsUri || undefined,
            audiences: guessAudiencesFromTypes(p.types, p.rating),
            notes: p.editorialSummary?.text || '来自 Google Maps Places API 实时检索。',
            source: 'osm_live' as const,
            distanceKm: dist,
          }
        },
      )
  } catch {
    return []
  }
}

/**
 * Live Google Places API (New) Nearby Search to snap a map click/tap
 * to real POIs (attractions, restaurants, cafes, museums, stations) within a tight radius.
 */
export async function searchNearbyGooglePlaces(
  lat: number,
  lng: number,
  radiusMeters = 85,
  apiKey?: string,
): Promise<ExplorePlace[]> {
  const key = apiKey || loadGoogleMapsApiKey()
  if (!key) return []
  const isExploreRadius = radiusMeters > 300

  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': isExploreRadius
          ? 'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.types,places.editorialSummary,places.googleMapsUri,places.currentOpeningHours.openNow,places.priceLevel,places.reviews'
          : 'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.types,places.editorialSummary',
      },
      body: JSON.stringify({
        languageCode: 'zh-CN',
        maxResultCount: isExploreRadius ? 12 : 6,
        rankPreference: isExploreRadius ? 'POPULARITY' : 'DISTANCE',
        locationRestriction: {
          circle: {
            center: { latitude: lat, longitude: lng },
            radius: radiusMeters,
          },
        },
      }),
    })
    if (!res.ok) return []
    const data = await res.json()
    const places = Array.isArray(data?.places) ? data.places : []
    const formatPrice = (lvl?: string): string | undefined => {
      switch (lvl) {
        case 'PRICE_LEVEL_FREE':
          return '免费'
        case 'PRICE_LEVEL_INEXPENSIVE':
          return '$'
        case 'PRICE_LEVEL_MODERATE':
          return '$$'
        case 'PRICE_LEVEL_EXPENSIVE':
          return '$$$'
        case 'PRICE_LEVEL_VERY_EXPENSIVE':
          return '$$$$'
        default:
          return undefined
      }
    }
    return places
      .filter((p: { location?: { latitude: number; longitude: number } }) => p.location)
      .map(
        (p: {
          id: string
          displayName?: { text: string }
          formattedAddress?: string
          location: { latitude: number; longitude: number }
          rating?: number
          userRatingCount?: number
          types?: string[]
          editorialSummary?: { text: string }
          googleMapsUri?: string
          currentOpeningHours?: { openNow?: boolean }
          priceLevel?: string
          reviews?: {
            authorAttribution?: { displayName?: string }
            rating?: number
            relativePublishTimeDescription?: string
            text?: { text?: string }
            originalText?: { text?: string }
          }[]
        }) => {
          const cat = mapGoogleTypesToCategory(p.types)
          const distM = Math.round(
            haversineKm(lat, lng, p.location.latitude, p.location.longitude) * 1000,
          )
          const mappedReviews = Array.isArray(p.reviews)
            ? p.reviews
                .map((rv) => ({
                  author: rv.authorAttribution?.displayName || 'Google 用户',
                  rating: typeof rv.rating === 'number' ? rv.rating : undefined,
                  relativeTime: rv.relativePublishTimeDescription || undefined,
                  text: (rv.text?.text || rv.originalText?.text || '').trim(),
                }))
                .filter((rv) => rv.text.length > 0)
                .slice(0, 5)
            : undefined
          return {
            id: `gnear-${p.id}`,
            title: p.displayName?.text || '附近地点',
            subtitle: p.editorialSummary?.text || p.formattedAddress || `距点击点约 ${distM}m`,
            category: cat,
            lat: p.location.latitude,
            lng: p.location.longitude,
            address: p.formattedAddress,
            rating: p.rating,
            userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
            editorialSummary: p.editorialSummary?.text || undefined,
            reviews: mappedReviews && mappedReviews.length > 0 ? mappedReviews : undefined,
            openNow:
              typeof p.currentOpeningHours?.openNow === 'boolean'
                ? p.currentOpeningHours.openNow
                : undefined,
            priceLevel: formatPrice(p.priceLevel),
            googleMapsUri: p.googleMapsUri || undefined,
            audiences: guessAudiencesFromTypes(p.types, p.rating),
            notes: p.editorialSummary?.text || p.formattedAddress || undefined,
            source: 'osm_live' as const,
            distanceKm: Math.round((distM / 1000) * 100) / 100,
          }
        },
      )
  } catch {
    return []
  }
}
