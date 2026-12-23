import { useState } from 'react'
import { X } from 'lucide-react'
import type { Trip } from '../types/travel'
import { diffDays } from '../utils/format'
import { CityAutocomplete } from './CityAutocomplete'

interface NewTripModalProps {
  open: boolean
  onClose: () => void
  onCreate: (trip: Trip) => void
}

export const COVER_OPTIONS = [
  { label: '京都古韵', url: './images/kyoto-cover.jpg' },
  { label: '冰岛雾海', url: './images/iceland-cover.jpg' },
  { label: '镰仓海岸', url: './images/tokyo-cover.jpg' },
  { label: '岚山竹林', url: './images/kyoto-bamboo.jpg' },
  { label: '阿尔卑斯雪湖', url: './images/alps-cover.jpg' },
  { label: '阿马尔菲海岸', url: './images/amalfi-cover.jpg' },
  { label: '巴黎晨光', url: './images/paris-cover.jpg' },
  { label: '暮色沙丘', url: './images/desert-cover.jpg' },
]

export function NewTripModal({ open, onClose, onCreate }: NewTripModalProps) {
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [region, setRegion] = useState('')
  const [startDate, setStartDate] = useState('2027-01-10')
  const [endDate, setEndDate] = useState('2027-01-13')
  const [currency, setCurrency] = useState('CNY')
  const [travelers, setTravelers] = useState(2)
  const [coverImage, setCoverImage] = useState(COVER_OPTIONS[0].url)

  if (!open) return null

  const computedDays = Math.max(1, diffDays(startDate, endDate) + 1)

  function handleStartChange(nextStart: string) {
    setStartDate(nextStart)
    if (diffDays(nextStart, endDate) < 0) {
      setEndDate(nextStart)
    }
  }

  function handleEndChange(nextEnd: string) {
    if (diffDays(startDate, nextEnd) < 0) {
      setEndDate(startDate)
    } else {
      setEndDate(nextEnd)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    onCreate({
      id: `trip-${Date.now().toString(36)}`,
      title: title.trim(),
      subtitle: subtitle.trim() || '慢慢走，认真记录沿途的光线、味道与故事。',
      region: region.trim() || '待定目的地',
      startDate,
      days: Math.min(60, computedDays),
      currency,
      travelers: Math.max(1, Number(travelers) || 1),
      coverImage,
      tags: ['自定义行程'],
      stops: [],
      updatedAt: new Date().toISOString(),
    })
    setTitle('')
    setSubtitle('')
    setRegion('')
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal-card wide"
        style={{ maxWidth: 640 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">创建新的旅行计划</h2>
            <p className="modal-sub">自由设置出发与返程日期，挑选杂志封面，立即开启规划</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <div className="field">
            <label className="field-label">行程标题 *</label>
            <input
              className="input"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：阿马尔菲 · 地中海悬崖漫游"
            />
          </div>
          <div className="field">
            <label className="field-label">一句话简介</label>
            <input
              className="input"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="会展示在旅行集锦杂志封面"
            />
          </div>
          <div className="form-grid-3">
            <div className="field">
              <label className="field-label">出发日期</label>
              <input
                id="new-trip-start-date"
                className="input"
                type="date"
                value={startDate}
                onChange={(e) => handleStartChange(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label">返程日期</label>
              <input
                id="new-trip-end-date"
                className="input"
                type="date"
                min={startDate}
                value={endDate}
                onChange={(e) => handleEndChange(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label">行程天数</label>
              <div
                className="input tabular-nums"
                style={{
                  background: 'var(--bg-canvas)',
                  color: 'var(--accent-pine)',
                  fontWeight: 600,
                }}
              >
                共 {computedDays} 天
              </div>
            </div>
          </div>
          <div className="form-grid-3">
            <div className="field">
              <label className="field-label">目的地（输入自动匹配）</label>
              <CityAutocomplete
                id="new-trip-region"
                value={region}
                onChange={setRegion}
                onSelect={(m) => setRegion(m.title)}
                placeholder="例如：北海道、巴黎、京都…"
                ariaLabel="选择目的地"
              />
            </div>
            <div className="field">
              <label className="field-label">同行人数</label>
              <input
                className="input"
                type="number"
                min={1}
                max={20}
                value={travelers}
                onChange={(e) => setTravelers(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label className="field-label">币种</label>
              <select
                className="select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                <option value="CNY">CNY (¥)</option>
                <option value="JPY">JPY (¥)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="TWD">TWD (NT$)</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label className="field-label">选择杂志封面 ({COVER_OPTIONS.length} 款精选)</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {COVER_OPTIONS.map((c) => (
                <button
                  key={c.url}
                  type="button"
                  onClick={() => setCoverImage(c.url)}
                  style={{
                    borderRadius: 'var(--radius-sm)',
                    overflow: 'hidden',
                    border:
                      coverImage === c.url
                        ? '2px solid var(--accent-terracotta)'
                        : '1px solid var(--border-subtle)',
                    padding: 0,
                    transition: 'transform 140ms ease',
                  }}
                >
                  <img
                    src={c.url}
                    alt={c.label}
                    style={{ width: '100%', height: 58, objectFit: 'cover' }}
                  />
                  <div
                    style={{
                      fontSize: 11,
                      padding: '4px 0',
                      background: coverImage === c.url ? 'var(--accent-terracotta-soft)' : 'var(--bg-surface)',
                      fontWeight: coverImage === c.url ? 600 : 400,
                    }}
                  >
                    {c.label}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn btn-primary">
            创建行程（{computedDays} 天）
          </button>
        </div>
      </form>
    </div>
  )
}
