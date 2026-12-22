import { useState } from 'react'
import { Check, Copy, Download, Printer, Sparkles } from 'lucide-react'
import type { TravelPhoto, Trip, UserProfile } from '../types/travel'
import {
  addDays,
  CATEGORY_META,
  computeTripStats,
  formatCurrency,
  generateTripMarkdown,
  getDayColor,
  getWeekdayLabel,
} from '../utils/format'
import { exportTripPosterPng } from '../utils/posterGenerator'
import { MapView } from './MapView'

interface HighlightReelViewProps {
  trip: Trip
  photos: TravelPhoto[]
  user: UserProfile | null
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void
}

export function HighlightReelView({
  trip,
  photos,
  user,
  onNotify,
}: HighlightReelViewProps) {
  const [exporting, setExporting] = useState(false)
  const [copied, setCopied] = useState(false)

  const stats = computeTripStats(trip)
  const tripPhotos = photos.filter((p) => p.tripId === trip.id)

  async function handleDownloadPoster() {
    setExporting(true)
    try {
      await exportTripPosterPng(trip, tripPhotos, user)
      onNotify('旅行集锦海报 PNG 已生成并开始下载', 'success')
    } catch {
      onNotify('海报导出失败，请稍后重试', 'error')
    } finally {
      setExporting(false)
    }
  }

  async function handleCopyMarkdown() {
    try {
      const md = generateTripMarkdown(trip)
      await navigator.clipboard.writeText(md)
      setCopied(true)
      onNotify('已复制 Markdown 行程集锦到剪贴板', 'success')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      onNotify('剪贴板复制失败', 'error')
    }
  }

  return (
    <div className="view-enter">
      {/* Action Pill Bar */}
      <div className="highlight-actions-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sparkles size={16} style={{ color: 'var(--accent-terracotta)' }} />
          <span style={{ fontWeight: 600, fontSize: 13.5 }}>
            旅行计划集锦 · 杂志排版预览
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn btn-secondary btn-sm"
            onClick={handleCopyMarkdown}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? '已复制' : '复制 Markdown'}
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => window.print()}
          >
            <Printer size={14} /> 打印 / 导出 PDF
          </button>
          <button
            id="btn-export-poster"
            className="btn btn-primary btn-sm"
            disabled={exporting}
            onClick={handleDownloadPoster}
          >
            <Download size={14} /> {exporting ? '正在渲染海报…' : '导出高清海报 PNG'}
          </button>
        </div>
      </div>

      {/* Magazine Document */}
      <article className="magazine-paper">
        {/* Full-bleed Cover */}
        <header className="mag-cover">
          <img
            src={trip.coverImage}
            alt={trip.title}
            className="mag-cover-img"
          />
          <div className="mag-cover-scrim" />
          <div className="mag-cover-content">
            <div>
              <div className="mag-issue-label">
                TRAVELBEAVER ISSUE · {trip.region} · {trip.startDate} —{' '}
                {addDays(trip.startDate, trip.days - 1)}
              </div>
              <h1 className="mag-title">{trip.title}</h1>
              <p className="mag-subtitle">{trip.subtitle}</p>
            </div>
            <div className="mag-author-card">
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="user-avatar"
                  style={{ width: 34, height: 34 }}
                />
              ) : (
                <span className="user-avatar" style={{ width: 34, height: 34 }}>
                  {(user?.name || '旅').slice(0, 1).toUpperCase()}
                </span>
              )}
              <div style={{ lineHeight: 1.25 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {user?.name || '河狸旅人'}
                </div>
                <div style={{ fontSize: 10.5, opacity: 0.8 }}>
                  {trip.travelers} 人同行 · 策展记录
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Stats Strip */}
        <div className="mag-stats-strip">
          <div className="mag-stat">
            <div className="mag-stat-val tabular-nums">{trip.days}</div>
            <div className="mag-stat-key">旅行天数</div>
          </div>
          <div className="mag-stat">
            <div className="mag-stat-val tabular-nums">{stats.totalStops}</div>
            <div className="mag-stat-key">精选地点</div>
          </div>
          <div className="mag-stat">
            <div className="mag-stat-val tabular-nums">{stats.totalKm} km</div>
            <div className="mag-stat-key">路线里程</div>
          </div>
          <div className="mag-stat">
            <div className="mag-stat-val tabular-nums">{tripPhotos.length}</div>
            <div className="mag-stat-key">珍藏影像</div>
          </div>
          <div className="mag-stat">
            <div className="mag-stat-val tabular-nums">
              {formatCurrency(stats.totalBudget, trip.currency)}
            </div>
            <div className="mag-stat-key">预计预算</div>
          </div>
        </div>

        <div className="mag-body">
          {/* Editorial Intro & Route Snapshot */}
          <section className="mag-map-section">
            <div>
              <div
                style={{
                  fontSize: 11.5,
                  letterSpacing: '0.12em',
                  color: 'var(--accent-terracotta)',
                  fontWeight: 600,
                  marginBottom: 8,
                }}
              >
                JOURNEY OVERVIEW · 旅程引言
              </div>
              <h2
                className="font-serif"
                style={{ fontSize: 24, fontWeight: 500, marginBottom: 12 }}
              >
                一条被风景与节奏温柔串联的路线
              </h2>
              <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.75, margin: 0 }}>
                {trip.summary || trip.subtitle}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
                {trip.tags.map((tag) => (
                  <span key={tag} className="badge status-planned">
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
            <div className="mag-map-frame">
              <MapView
                stops={trip.stops}
                activeDay="all"
                selectedStopId={null}
                onSelectStop={() => {}}
                compact
              />
            </div>
          </section>

          {/* Day-by-day Editorial Chapters */}
          {Array.from({ length: trip.days }).map((_, d) => {
            const dateStr = addDays(trip.startDate, d)
            const dayStops = trip.stops
              .filter((s) => s.dayIndex === d)
              .sort((a, b) => a.order - b.order)
            const dayPhotos = tripPhotos.filter((p) => p.dayIndex === d)
            const color = getDayColor(d)

            return (
              <section key={d} className="mag-chapter">
                <div className="mag-chapter-head">
                  <div>
                    <div className="mag-chapter-num" style={{ color }}>
                      Chapter 0{d + 1} · {dateStr} {getWeekdayLabel(dateStr)}
                    </div>
                    <h2 className="mag-chapter-title">
                      第 {d + 1} 天 · {dayStops[0]?.title || '自由漫步'}
                    </h2>
                  </div>
                  <span className="badge status-planned">
                    {dayStops.length} 处地点 · {dayPhotos.length} 张照片
                  </span>
                </div>

                {dayStops.length > 0 && (
                  <div className="mag-timeline-grid">
                    {dayStops.map((s, idx) => (
                      <div key={s.id} className="mag-stop-item">
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            marginBottom: 6,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 11.5,
                              fontWeight: 600,
                              color,
                            }}
                            className="tabular-nums"
                          >
                            0{idx + 1} · {s.startTime}
                          </span>
                          <span className={`badge ${CATEGORY_META[s.category].bgClass}`}>
                            {CATEGORY_META[s.category].label}
                          </span>
                        </div>
                        <div style={{ fontWeight: 600, fontSize: 14.5 }}>{s.title}</div>
                        {s.notes && (
                          <div
                            style={{
                              fontSize: 12.5,
                              color: 'var(--ink-secondary)',
                              marginTop: 5,
                              lineHeight: 1.5,
                            }}
                          >
                            {s.notes}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {dayPhotos.length > 0 && (
                  <div className="mag-photo-strip">
                    {dayPhotos.map((ph) => (
                      <figure key={ph.id} className="mag-photo-figure">
                        <img src={ph.thumbUrl || ph.url} alt={ph.caption} />
                        <figcaption>{ph.caption}</figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </div>

        <footer className="mag-colophon">
          <span>海狸旅行 TravelBeaver · 个人旅行计划与影像集锦</span>
          <span>
            编辑：{user?.name || '河狸旅人'} · 生成于 {new Date().toLocaleDateString('zh-CN')}
          </span>
        </footer>
      </article>
    </div>
  )
}
