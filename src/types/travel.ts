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
  | 'museum'
  | 'food'
  | 'cafe'
  | 'stay'
  | 'transit'
  | 'shop'
  | 'nature'

export type StopStatus = 'draft' | 'planned' | 'active' | 'done' | 'skipped'

export type FlightAlertStatus =
  | 'scheduled'
  | 'active'
  | 'landed'
  | 'delayed'
  | 'cancelled'
  | 'diverted'
  | 'unknown'

export interface FlightInfo {
  flightNumber: string
  airline?: string
  depAirport?: string
  depIata?: string
  depTerminal?: string
  depGate?: string
  arrAirport?: string
  arrIata?: string
  arrTerminal?: string
  arrGate?: string
  scheduledDep?: string
  estimatedDep?: string
  scheduledArr?: string
  estimatedArr?: string
  status: FlightAlertStatus
  delayMinutes?: number
  lastCheckedAt?: string
  source?: 'aviationstack' | 'airlabs' | 'manual'
}

export interface TravelStop {
  id: string
  dayIndex: number // 0-based index relative to trip.startDate; -1 means Draft / 待排期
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
  /** Optional explicit end day (for cross-day transit like overnight flights/trains) */
  endDayIndex?: number
  /** Optional explicit arrival / end time "HH:MM" */
  endTime?: string
  /** Optional transport subtype for transit stops */
  transitType?: 'flight' | 'train' | 'bus' | 'ferry' | 'drive' | 'walk' | 'bike'
  /** Optional real-time flight info & delay/abnormal alert state */
  flight?: FlightInfo
  /** Optional collaborator names assigned to this stop */
  assignees?: string[]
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

export type ActiveView = 'itinerary' | 'explore' | 'schedule' | 'photos' | 'highlight'

export type MapEngine = 'osm' | 'google'

export type TravelMode = 'driving' | 'walking' | 'cycling' | 'rail' | 'bus'

export type AudienceTag = 'all' | 'family' | 'couple' | 'solo' | 'senior' | 'photo' | 'foodie'

export interface PlaceReview {
  author: string
  rating?: number
  relativeTime?: string
  text: string
}

export interface ExplorePlace {
  id: string
  title: string
  subtitle?: string
  category: PlaceCategory
  lat: number
  lng: number
  address?: string
  cuisine?: string
  openingHours?: string
  rating?: number
  userRatingCount?: number
  editorialSummary?: string
  reviews?: PlaceReview[]
  openNow?: boolean
  priceLevel?: string
  googleMapsUri?: string
  audiences: AudienceTag[]
  notes?: string
  source: 'osm_live' | 'curated'
  distanceKm?: number
}

export interface RouteStep {
  instruction: string
  distanceText: string
  durationText: string
  mode: 'walk' | 'rail' | 'bus' | 'transit' | 'drive' | 'cycle'
  lineName?: string
  lineColor?: string
  vehicleName?: string
  headsign?: string
  numStops?: number
  departureStop?: string
  arrivalStop?: string
  departureTime?: string
  arrivalTime?: string
}

export interface DetailedRouteOption {
  id: string
  label: string
  summary: string
  distanceKm: number
  durationMin: number
  source: 'google_transit' | 'osrm' | 'estimate'
  steps: RouteStep[]
}

export interface RouteLeg {
  fromTitle: string
  toTitle: string
  distanceKm: number
  durationMin: number
}

export interface RouteResult {
  coordinates: [number, number][] // [lat, lng]
  distanceKm: number
  durationMin: number
  legs: RouteLeg[]
  isFallback: boolean
  mode: TravelMode
}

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
