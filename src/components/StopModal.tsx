import { useEffect, useState } from 'react'
import { ExternalLink, Trash2, X } from 'lucide-react'
import type { PlaceCategory, StopStatus, TravelStop, Trip } from '../types/travel'
import { addDays, CATEGORY_META, STATUS_META } from '../utils/format'
import { TRANSIT_TYPE_META, type TransitSubtype } from '../utils/stayTransit'

interface StopModalProps {
  open: boolean
  trip: Trip
  editingStop: TravelStop | null
  defaultDayIndex: number
  onClose: () => void
  onSave: (stop: TravelStop) => void
  onDelete: (stopId: string) => void
}

export function StopModal({
  open,
  trip,
  editingStop,
  defaultDayIndex,
  onClose,
  onSave,
  onDelete,
}: StopModalProps) {
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [dayIndex, setDayIndex] = useState(defaultDayIndex)
  const [endDayIndex, setEndDayIndex] = useState<string>('')
  const [category, setCategory] = useState<PlaceCategory>('sight')
  const [transitType, setTransitType] = useState<TransitSubtype>('flight')
  const [status, setStatus] = useState<StopStatus>('planned')
  const [startTime, setStartTime] = useState('10:00')
  const [endTime, setEndTime] = useState('')
  const [durationMinutes, setDurationMinutes] = useState(90)
  const [assigneesInput, setAssigneesInput] = useState('')
  const [cost, setCost] = useState(0)
  const [lat, setLat] = useState(35.0037)
  const [lng, setLng] = useState(135.7756)
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [googleMapsUrl, setGoogleMapsUrl] = useState('')

  useEffect(() => {
    if (!open) return
    if (editingStop) {
      setTitle(editingStop.title)
      setSubtitle(editingStop.subtitle || '')
      setDayIndex(editingStop.dayIndex)
      setEndDayIndex(
        editingStop.endDayIndex !== undefined ? String(editingStop.endDayIndex) : '',
      )
      setCategory(editingStop.category)
      setTransitType(editingStop.transitType || 'flight')
      setStatus(editingStop.status)
      setStartTime(editingStop.startTime)
      setEndTime(editingStop.endTime || '')
      setDurationMinutes(editingStop.durationMinutes)
      setAssigneesInput((editingStop.assignees || []).join(', '))
      setCost(editingStop.cost || 0)
      setLat(editingStop.lat)
      setLng(editingStop.lng)
      setAddress(editingStop.address || '')
      setNotes(editingStop.notes || '')
      setGoogleMapsUrl(editingStop.googleMapsUrl || '')
    } else {
      const refStop = trip.stops.find((s) => s.dayIndex === defaultDayIndex) || trip.stops[0]
      setTitle('')
      setSubtitle('')
      setDayIndex(defaultDayIndex)
      setEndDayIndex('')
      setCategory('sight')
      setTransitType('flight')
      setStatus(defaultDayIndex < 0 ? 'draft' : 'planned')
      setStartTime('10:00')
      setEndTime('')
      setDurationMinutes(90)
      setAssigneesInput('')
      setCost(0)
      setLat(refStop ? refStop.lat + 0.004 : 35.0037)
      setLng(refStop ? refStop.lng + 0.004 : 135.7756)
      setAddress('')
      setNotes('')
      setGoogleMapsUrl('')
    }
  }, [open, editingStop, defaultDayIndex, trip.stops])

  if (!open) return null

  const isStayForm = category === 'stay'
  const isTransitForm = category === 'transit'
  const stayNights =
    isStayForm && dayIndex >= 0 && endDayIndex !== '' && Number(endDayIndex) > dayIndex
      ? Number(endDayIndex) - dayIndex
      : 0

  function handleCategoryChange(next: PlaceCategory) {
    setCategory(next)
    if (next === 'stay' && !editingStop) {
      setStartTime('15:00')
      setEndTime('11:00')
      if (dayIndex >= 0 && dayIndex + 1 < trip.days) {
        setEndDayIndex(String(dayIndex + 1))
      }
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    const nextOrder = editingStop
      ? editingStop.order
      : trip.stops.filter((s) => s.dayIndex === dayIndex).length
    const parsedAssignees = assigneesInput
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)

    onSave({
      id: editingStop?.id || `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      dayIndex,
      endDayIndex:
        endDayIndex !== '' && Number(endDayIndex) >= dayIndex && dayIndex >= 0
          ? Number(endDayIndex)
          : undefined,
      order: nextOrder,
      title: title.trim(),
      subtitle: subtitle.trim() || undefined,
      category,
      transitType: isTransitForm ? transitType : undefined,
      status: dayIndex < 0 ? 'draft' : status,
      startTime,
      endTime: endTime.trim() || undefined,
      durationMinutes: isStayForm ? 60 : Math.max(15, Number(durationMinutes) || 60),
      assignees: parsedAssignees.length ? parsedAssignees : undefined,
      cost: Math.max(0, Number(cost) || 0),
      currency: trip.currency,
      lat: Number(lat) || 35.0,
      lng: Number(lng) || 135.7,
      address: address.trim() || undefined,
      notes: notes.trim() || undefined,
      googleMapsUrl:
        googleMapsUrl.trim() ||
        `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
      source: editingStop?.source || 'manual',
    })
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
            <h2 className="modal-title">{editingStop ? '编辑行程地点' : '新增行程地点'}</h2>
            <p className="modal-sub">支持归类为待排期 / 跨天交通（如航班），以及指派同行负责人</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field">
            <label className="field-label">地点 / 航班名称 *</label>
            <input
              className="input"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：南禅寺水路阁 或 航班 NH968"
            />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label className="field-label">
                {isStayForm ? '入住日期' : isTransitForm ? '出发日期' : '所在日程'}
              </label>
              <select
                className="select"
                value={dayIndex}
                onChange={(e) => setDayIndex(Number(e.target.value))}
              >
                <option value={-1}>想去清单 (待排期)</option>
                {Array.from({ length: trip.days }).map((_, d) => (
                  <option key={d} value={d}>
                    Day {d + 1} · {addDays(trip.startDate, d)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label">
                {isStayForm
                  ? `退房日期${stayNights > 0 ? `（共 ${stayNights} 晚）` : ''}`
                  : isTransitForm
                    ? '抵达日期（跨天可选）'
                    : '结束日期（可选）'}
              </label>
              <select
                className="select"
                value={endDayIndex}
                onChange={(e) => setEndDayIndex(e.target.value)}
                disabled={dayIndex < 0}
              >
                <option value="">{isStayForm ? '当天退房 / 单日' : '同一天'}</option>
                {Array.from({ length: trip.days }).map((_, d) =>
                  d >= dayIndex ? (
                    <option key={d} value={String(d)}>
                      Day {d + 1} · {addDays(trip.startDate, d)}
                    </option>
                  ) : null,
                )}
              </select>
            </div>
          </div>

          <div className="form-grid-3">
            <div className="field">
              <label className="field-label">类别</label>
              <select
                className="select"
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as PlaceCategory)}
              >
                {Object.entries(CATEGORY_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            {isTransitForm ? (
              <div className="field">
                <label className="field-label">交通类型</label>
                <select
                  className="select"
                  value={transitType}
                  onChange={(e) => setTransitType(e.target.value as TransitSubtype)}
                >
                  {Object.entries(TRANSIT_TYPE_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.emoji} {v.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="field">
                <label className="field-label">状态</label>
                <select
                  className="select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as StopStatus)}
                >
                  {Object.entries(STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="field">
              <label className="field-label">预计花费 ({trip.currency})</label>
              <input
                className="input"
                type="number"
                min={0}
                value={cost}
                onChange={(e) => setCost(Number(e.target.value))}
              />
            </div>
          </div>

          <div className={isStayForm ? 'form-grid-2' : 'form-grid-3'}>
            <div className="field">
              <label className="field-label">
                {isStayForm ? '入住时间' : isTransitForm ? '出发时间' : '开始时间'}
              </label>
              <input
                className="input"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label">
                {isStayForm ? '退房时间' : isTransitForm ? '抵达时间' : '结束时间'}
              </label>
              <input
                className="input"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </div>
            {!isStayForm && (
              <div className="field">
                <label className="field-label">停留 / 行程时长（分钟）</label>
                <input
                  className="input"
                  type="number"
                  min={15}
                  step={15}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                />
              </div>
            )}
          </div>

          <div className="field">
            <label className="field-label">协作负责人（多人用逗号分隔，可选）</label>
            <input
              className="input"
              value={assigneesInput}
              onChange={(e) => setAssigneesInput(e.target.value)}
              placeholder="例如：林屿, 小明"
            />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label className="field-label">纬度 Latitude</label>
              <input
                className="input tabular-nums"
                type="number"
                step="any"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label className="field-label">经度 Longitude</label>
              <input
                className="input tabular-nums"
                type="number"
                step="any"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="field">
            <label className="field-label">地址</label>
            <input
              className="input"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="可选"
            />
          </div>

          <div className="field">
            <label className="field-label">旅行手记 / 贴士</label>
            <textarea
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="记录预约信息、航站楼、最佳光线时间…"
            />
          </div>

          {editingStop?.googleMapsUrl && (
            <a
              href={editingStop.googleMapsUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary btn-sm"
              style={{ alignSelf: 'flex-start' }}
            >
              <ExternalLink size={13} /> 在 Google Maps 中打开
            </a>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: editingStop ? 'space-between' : 'flex-end' }}>
          {editingStop && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => {
                onDelete(editingStop.id)
                onClose()
              }}
            >
              <Trash2 size={14} /> 删除地点
            </button>
          )}
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              保存地点
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
