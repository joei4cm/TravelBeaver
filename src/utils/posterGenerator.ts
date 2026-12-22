import type { TravelPhoto, Trip, UserProfile } from '../types/travel'
import { addDays, computeTripStats, formatCurrency } from './format'

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const ir = img.width / img.height
  const cr = w / h
  let sx = 0
  let sy = 0
  let sw = img.width
  let sh = img.height
  if (ir > cr) {
    sw = img.height * cr
    sx = (img.width - sw) / 2
  } else {
    sh = img.width / cr
    sy = (img.height - sh) / 2
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

/**
 * Renders an editorial magazine poster PNG (1080 × 1560) and triggers download.
 */
export async function exportTripPosterPng(
  trip: Trip,
  photos: TravelPhoto[],
  user: UserProfile | null,
): Promise<void> {
  const W = 1080
  const H = 1560
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  // Warm parchment background
  ctx.fillStyle = '#F6F2EA'
  ctx.fillRect(0, 0, W, H)

  // Cover image
  const cover = await loadImage(trip.coverImage)
  ctx.save()
  drawRoundedRect(ctx, 52, 52, W - 104, 560, 26)
  ctx.clip()
  if (cover) {
    drawCoverImage(ctx, cover, 52, 52, W - 104, 560)
  } else {
    ctx.fillStyle = '#2D5A4A'
    ctx.fillRect(52, 52, W - 104, 560)
  }
  const grad = ctx.createLinearGradient(0, 280, 0, 612)
  grad.addColorStop(0, 'rgba(22,20,17,0)')
  grad.addColorStop(1, 'rgba(22,20,17,0.82)')
  ctx.fillStyle = grad
  ctx.fillRect(52, 280, W - 104, 332)
  ctx.restore()

  // Cover typography
  ctx.fillStyle = 'rgba(255,253,249,0.85)'
  ctx.font = '600 20px "Inter", "Noto Sans SC", sans-serif'
  ctx.fillText(`TRAVELBEAVER · ${trip.region.toUpperCase()}`, 96, 470)

  ctx.fillStyle = '#FFFDF9'
  ctx.font = '600 58px "Noto Serif SC", Georgia, serif'
  ctx.fillText(trip.title.slice(0, 18), 96, 542)

  ctx.fillStyle = 'rgba(255,253,249,0.88)'
  ctx.font = '400 24px "Noto Sans SC", sans-serif'
  ctx.fillText(`${trip.startDate} — ${addDays(trip.startDate, trip.days - 1)} · 共 ${trip.days} 天`, 96, 584)

  // Stats strip
  const stats = computeTripStats(trip)
  const items = [
    { val: `${trip.days}`, label: '旅行天数' },
    { val: `${stats.totalStops}`, label: '打卡地点' },
    { val: `${stats.totalKm} km`, label: '路线里程' },
    { val: formatCurrency(stats.totalBudget, trip.currency), label: '预计预算' },
  ]
  const cardY = 648
  ctx.save()
  drawRoundedRect(ctx, 52, cardY, W - 104, 134, 20)
  ctx.fillStyle = '#FFFDF9'
  ctx.fill()
  ctx.strokeStyle = 'rgba(36,32,26,0.1)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.restore()

  items.forEach((it, idx) => {
    const cx = 52 + ((W - 104) / 4) * (idx + 0.5)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#1F2421'
    ctx.font = '600 36px "Fraunces", "Noto Serif SC", serif'
    ctx.fillText(it.val, cx, cardY + 62)
    ctx.fillStyle = '#7C827B'
    ctx.font = '500 18px "Noto Sans SC", sans-serif'
    ctx.fillText(it.label, cx, cardY + 98)
  })
  ctx.textAlign = 'left'

  // Day highlights list
  ctx.fillStyle = '#C2593F'
  ctx.font = '600 18px "Inter", "Noto Sans SC", sans-serif'
  ctx.fillText('ITINERARY HIGHLIGHTS · 行程精选', 64, 842)

  let y = 890
  for (let d = 0; d < Math.min(trip.days, 4); d++) {
    const dayStops = trip.stops
      .filter((s) => s.dayIndex === d)
      .sort((a, b) => a.order - b.order)
    ctx.fillStyle = '#1F2421'
    ctx.font = '600 24px "Noto Serif SC", Georgia, serif'
    ctx.fillText(`Day ${d + 1}  ·  ${addDays(trip.startDate, d)}`, 64, y)
    const names = dayStops.map((s) => s.title).join('  →  ') || '自由探索'
    ctx.fillStyle = '#535954'
    ctx.font = '400 20px "Noto Sans SC", sans-serif'
    const clipped = names.length > 44 ? `${names.slice(0, 44)}…` : names
    ctx.fillText(clipped, 64, y + 34)
    y += 82
  }

  // Photo strip (up to 3 photos)
  const tripPhotos = photos.filter((p) => p.tripId === trip.id).slice(0, 3)
  const photoY = 1236
  if (tripPhotos.length > 0) {
    const gap = 20
    const colW = (W - 104 - gap * 2) / 3
    for (let i = 0; i < tripPhotos.length; i++) {
      const im = await loadImage(tripPhotos[i].thumbUrl || tripPhotos[i].url)
      const px = 52 + i * (colW + gap)
      ctx.save()
      drawRoundedRect(ctx, px, photoY, colW, 210, 16)
      ctx.clip()
      if (im) drawCoverImage(ctx, im, px, photoY, colW, 210)
      else {
        ctx.fillStyle = '#EDE7DB'
        ctx.fillRect(px, photoY, colW, 210)
      }
      ctx.restore()
    }
  }

  // Footer colophon
  ctx.fillStyle = '#7C827B'
  ctx.font = '500 18px "Inter", "Noto Sans SC", sans-serif'
  ctx.fillText(
    `编辑：${user?.name || '河狸旅人'}  ·  由 TravelBeaver 河狸漫旅生成`,
    64,
    1506,
  )
  ctx.textAlign = 'right'
  ctx.fillText(`${new Date().toLocaleDateString('zh-CN')}`, W - 64, 1506)

  const a = document.createElement('a')
  a.href = canvas.toDataURL('image/png')
  a.download = `TravelBeaver-${trip.title.replace(/\s+/g, '-')}.png`
  a.click()
}
