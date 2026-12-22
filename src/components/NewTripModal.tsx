import { useState } from 'react'
import { X } from 'lucide-react'
import type { Trip } from '../types/travel'

interface NewTripModalProps {
  open: boolean
  onClose: () => void
  onCreate: (trip: Trip) => void
}

const COVER_OPTIONS = [
  { label: '京都古韵', url: './images/kyoto-cover.jpg' },
  { label: '冰岛雾海', url: './images/iceland-cover.jpg' },
  { label: '镰仓海岸', url: './images/tokyo-cover.jpg' },
  { label: '岚山竹林', url: './images/kyoto-bamboo.jpg' },
]

export function NewTripModal({ open, onClose, onCreate }: NewTripModalProps) {
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [region, setRegion] = useState('')
  const [startDate, setStartDate] = useState('2027-01-10')
  const [days, setDays] = useState(4)
  const [currency, setCurrency] = useState('CNY')
  const [travelers, setTravelers] = useState(2)
  const [coverImage, setCoverImage] = useState(COVER_OPTIONS[0].url)

  if (!open) return null

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    onCreate({
      id: `trip-${Date.now().toString(36)}`,
      title: title.trim(),
      subtitle: subtitle.trim() || '慢慢走，认真记录沿途的光线、味道与故事。',
      region: region.trim() || '待定目的地',
      startDate,
      days: Math.max(1, Math.min(30, Number(days) || 3)),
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
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">创建新的旅行计划</h2>
            <p className="modal-sub">设定日期与封面后，即可导入 Google Maps 地点或手动编排</p>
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
              placeholder="例如：大理 · 苍山洱海慢游四日"
            />
          </div>
          <div className="field">
            <label className="field-label">一句话简介</label>
            <input
              className="input"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="会展示在旅行集锦封面"
            />
          </div>
          <div className="form-grid-2">
            <div className="field">
              <label className="field-label">目的地</label>
              <input
                className="input"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="例如：云南 · 大理"
              />
            </div>
            <div className="field">
              <label className="field-label">出发日期</label>
              <input
                className="input"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
          </div>
          <div className="form-grid-3">
            <div className="field">
              <label className="field-label">天数</label>
              <input
                className="input"
                type="number"
                min={1}
                max={30}
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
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
            <label className="field-label">选择杂志封面</label>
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
                  }}
                >
                  <img
                    src={c.url}
                    alt={c.label}
                    style={{ width: '100%', height: 54, objectFit: 'cover' }}
                  />
                  <div style={{ fontSize: 11, padding: '3px 0', background: 'var(--bg-surface)' }}>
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
            创建行程
          </button>
        </div>
      </form>
    </div>
  )
}
