import type { TravelPhoto, Trip } from '../types/travel'

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem('travelbeaver_cf_token')
  } catch {
    return null
  }
}

export function isCloudEnabled(): boolean {
  return Boolean(API_BASE && getStoredToken())
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  if (!API_BASE) return null
  const token = getStoredToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  try {
    const res = await fetch(`${API_BASE}${path}`, { ...init, headers })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

export interface TripMember {
  user_id: string
  user_name: string
  user_email: string
  user_avatar: string
  role: 'owner' | 'editor' | 'viewer'
  joined_at: string
}

export interface SharedPreviewPayload {
  role: 'viewer' | 'editor'
  trip: Trip
  ownerName: string
  photos: TravelPhoto[]
}

export async function fetchCloudWorkspace(): Promise<{
  trips: (Trip & { role?: 'owner' | 'editor' | 'viewer'; ownerName?: string })[]
  photos: TravelPhoto[]
} | null> {
  return apiFetch('/api/trips')
}

export async function upsertCloudTrip(trip: Trip): Promise<boolean> {
  const res = await apiFetch<{ ok: boolean }>(`/api/trips/${encodeURIComponent(trip.id)}`, {
    method: 'PUT',
    body: JSON.stringify(trip),
  })
  return Boolean(res?.ok)
}

export async function createShareLink(
  tripId: string,
  role: 'viewer' | 'editor',
): Promise<{ token: string; role: 'viewer' | 'editor'; shareUrl: string } | null> {
  return apiFetch(`/api/trips/${encodeURIComponent(tripId)}/share`, {
    method: 'POST',
    body: JSON.stringify({ role }),
  })
}

export async function fetchTripMembers(tripId: string): Promise<TripMember[]> {
  const res = await apiFetch<{ members: TripMember[] }>(
    `/api/trips/${encodeURIComponent(tripId)}/members`,
  )
  return res?.members || []
}

export async function fetchSharedTrip(token: string): Promise<SharedPreviewPayload | null> {
  if (!API_BASE) return null
  try {
    const res = await fetch(`${API_BASE}/api/shared/${encodeURIComponent(token)}`)
    if (!res.ok) return null
    return (await res.json()) as SharedPreviewPayload
  } catch {
    return null
  }
}

export async function joinSharedTrip(
  token: string,
): Promise<{ ok: boolean; tripId: string; role: 'owner' | 'editor' | 'viewer' } | null> {
  return apiFetch(`/api/shared/${encodeURIComponent(token)}/join`, { method: 'POST' })
}

export async function uploadCloudPhoto(
  tripId: string,
  payload: {
    id: string
    dayIndex: number
    stopId?: string
    caption: string
    mood?: string
    takenAt: string
    dataUrl: string
    width?: number
    height?: number
  },
): Promise<TravelPhoto | null> {
  const res = await apiFetch<{ photo: TravelPhoto }>(
    `/api/trips/${encodeURIComponent(tripId)}/photos`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
  return res?.photo || null
}

export async function deleteCloudPhoto(photoId: string): Promise<boolean> {
  const res = await apiFetch<{ ok: boolean }>(`/api/photos/${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
  })
  return Boolean(res?.ok)
}
