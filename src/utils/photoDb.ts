import type { TravelPhoto } from '../types/travel'

const DB_NAME = 'travelbeaver_photos_v1'
const STORE_NAME = 'photos'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function getAllStoredPhotos(): Promise<TravelPhoto[]> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).getAll()
      req.onsuccess = () => resolve(req.result || [])
      req.onerror = () => reject(req.error)
    })
  } catch {
    return []
  }
}

export async function saveStoredPhoto(photo: TravelPhoto): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(photo)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function deleteStoredPhoto(id: string): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/**
 * Compresses an uploaded image file via HTML5 canvas to stay lightweight
 * and ultra-fast inside IndexedDB.
 */
export async function compressImageFile(
  file: File,
  maxWidth = 1400,
  quality = 0.82,
): Promise<{ dataUrl: string; thumbUrl: string; width: number; height: number }> {
  const bitmapUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = reject
    el.src = bitmapUrl
  })

  const scale = img.width > maxWidth ? maxWidth / img.width : 1
  const w = Math.round(img.width * scale)
  const h = Math.round(img.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0, w, h)
  const dataUrl = canvas.toDataURL('image/jpeg', quality)

  const thumbScale = img.width > 480 ? 480 / img.width : 1
  const tc = document.createElement('canvas')
  tc.width = Math.round(img.width * thumbScale)
  tc.height = Math.round(img.height * thumbScale)
  tc.getContext('2d')!.drawImage(img, 0, 0, tc.width, tc.height)
  const thumbUrl = tc.toDataURL('image/jpeg', 0.72)

  return { dataUrl, thumbUrl, width: w, height: h }
}
