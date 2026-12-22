import { SEED_TRIPS } from '../data/seedTrips'
import type { AuthConfig, Trip, UserProfile } from '../types/travel'

const KEY_SESSION = 'travelbeaver_session_v1'
const KEY_AUTH_CFG = 'travelbeaver_auth_cfg_v1'
const KEY_TRIPS_PREFIX = 'travelbeaver_trips_v1_'

export function loadSession(): UserProfile | null {
  try {
    const raw = localStorage.getItem(KEY_SESSION)
    return raw ? (JSON.parse(raw) as UserProfile) : null
  } catch {
    return null
  }
}

export function saveSession(user: UserProfile | null): void {
  if (!user) {
    localStorage.removeItem(KEY_SESSION)
  } else {
    localStorage.setItem(KEY_SESSION, JSON.stringify(user))
  }
}

export function loadAuthConfig(): AuthConfig {
  const envGoogleId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || undefined
  try {
    const raw = localStorage.getItem(KEY_AUTH_CFG)
    const saved = raw ? (JSON.parse(raw) as AuthConfig) : {}
    return {
      ...saved,
      googleClientId: saved.googleClientId || envGoogleId,
    }
  } catch {
    return { googleClientId: envGoogleId }
  }
}

export function saveAuthConfig(cfg: AuthConfig): void {
  localStorage.setItem(KEY_AUTH_CFG, JSON.stringify(cfg))
}

export function loadUserTrips(userId: string): Trip[] {
  try {
    const raw = localStorage.getItem(`${KEY_TRIPS_PREFIX}${userId}`)
    if (!raw) return structuredClone(SEED_TRIPS)
    const parsed = JSON.parse(raw) as Trip[]
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : structuredClone(SEED_TRIPS)
  } catch {
    return structuredClone(SEED_TRIPS)
  }
}

export function saveUserTrips(userId: string, trips: Trip[]): void {
  try {
    localStorage.setItem(`${KEY_TRIPS_PREFIX}${userId}`, JSON.stringify(trips))
  } catch {
    // Ignore quota warnings gracefully
  }
}
