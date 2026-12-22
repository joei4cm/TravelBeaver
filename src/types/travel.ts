export type AuthProvider = 'google' | 'github' | 'guest'

export interface UserProfile {
  id: string
  provider: AuthProvider
  name: string
  handle: string
  email: string
  avatarUrl: string
  mode: 'local' | 'oauth' | 'api'
  signedInAt: string
}

export interface AuthConfig {
  googleClientId?: string
  githubClientId?: string
}

export type PlaceCategory =
  | 'sight'
  | 'food'
  | 'stay'
  | 'transit'
  | 'shop'
  | 'nature'

export type StopStatus = 'planned' | 'active' | 'done' | 'skipped'

export interface TravelStop {
  id: string
  dayIndex: number // 0-based index relative to trip.startDate
  order: number
  title: string
  subtitle?: string
  category: PlaceCategory
  status: StopStatus
  lat: number
  lng: number
  address?: string
  startTime: string // "HH:MM"
  durationMinutes: number
  cost?: number
  currency?: string
  notes?: string
  googleMapsUrl?: string
  source?: 'manual' | 'google_maps' | 'geojson' | 'template'
}

export interface TravelPhoto {
  id: string
  tripId: string
  stopId?: string
  dayIndex: number
  caption: string
  mood?: string
  takenAt: string // ISO or YYYY-MM-DD
  /** Either an IndexedDB-stored data URL or a bundled static asset path */
  url: string
  /** Smaller thumbnail data URL for fast grids */
  thumbUrl?: string
  width?: number
  height?: number
  isBuiltIn?: boolean
}

export interface Trip {
  id: string
  title: string
  subtitle: string
  region: string
  startDate: string // "YYYY-MM-DD"
  days: number
  coverImage: string
  currency: string
  travelers: number
  accentColor?: string
  summary?: string
  tags: string[]
  stops: TravelStop[]
  updatedAt: string
}

export type ActiveView = 'itinerary' | 'week' | 'month' | 'photos' | 'highlight'

export interface ImportedPlaceDraft {
  id: string
  title: string
  lat: number
  lng: number
  address?: string
  category: PlaceCategory
  googleMapsUrl?: string
  notes?: string
  durationMinutes: number
  source: 'google_maps' | 'geojson' | 'template' | 'manual'
}

export interface ToastMessage {
  id: string
  type: 'info' | 'success' | 'warning' | 'error'
  message: string
}
