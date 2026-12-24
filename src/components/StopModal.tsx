import { useEffect, useState } from 'react'
import { AlertTriangle, ExternalLink, Loader2, RefreshCw, Trash2, X } from 'lucide-react'
import type {
  FlightAlertStatus,
  FlightInfo,
  PlaceCategory,
  StopStatus,
  TravelStop,
  Trip,
} from '../types/travel'
import { addDays, CATEGORY_META, STATUS_META } from '../utils/format'
import {
  buildFlightTrackerUrls,
  extractFlightCode,
  fetchLiveFlightStatus,
  FLIGHT_STATUS_OPTIONS,
  formatFlightTimeHHMM,
  getFlightAlertMeta,
} from '../utils/flightStatus'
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
  const [flightCode, setFlightCode] = useState('')
  const [flightInfo, setFlightInfo] = useState<FlightInfo | null>(null)
  const [flightLoading, setFlightLoading] = useState(false)
  const [flightMsg, setFlightMsg] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null)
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
    setFlightMsg(null)
    setFlightLoading(false)
    if (editingStop) {
      setTitle(editingStop.title)
      setSubtitle(editingStop.subtitle || '')
      setDayIndex(editingStop.dayIndex)
      setEndDayIndex(
        editingStop.endDayIndex !== undefined ? String(editingStop.endDayIndex) : '',
      )
      setCategory(editingStop.category)
      setTransitType(editingStop.transitType || 'flight')
      setFlightInfo(editingStop.flight || null)
      setFlightCode(editingStop.flight?.flightNumber || extractFlightCode(editingStop.title))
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
      setFlightInfo(null)
      setFlightCode('')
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

  async function handleLookupFlight() {
    const code = (flightCode || extractFlightCode(title)).trim().toUpperCase().replace(/\s+/g, '')
    if (!code) {
      setFlightMsg({ type: 'warn', text: '请先输入航班号（例如 NH968、MU575）' })
      return
    }
    setFlightCode(code)
    setFlightLoading(true)
    setFlightMsg(null)
    try {
      const dateStr = dayIndex >= 0 ? addDays(trip.startDate, dayIndex) : undefined
      const res = await fetchLiveFlightStatus(code, dateStr)
      if (res.flight) {
        setFlightInfo(res.flight)
        const depHH = formatFlightTimeHHMM(res.flight.estimatedDep || res.flight.scheduledDep)
        const arrHH = formatFlightTimeHHMM(res.flight.estimatedArr || res.flight.scheduledArr)
        if (depHH) setStartTime(depHH)
        if (arrHH) setEndTime(arrHH)
        const meta = getFlightAlertMeta(res.flight)
        setFlightMsg({
          type: meta.severity === 'danger' ? 'err' : meta.severity === 'warn' ? 'warn' : 'ok',
          text: `已获取实时航班状态：${meta.label}`,
        })
      } else {
        setFlightInfo((prev) => ({
          ...(prev || { status: 'scheduled' }),
          flightNumber: code,
          source: prev?.source || 'manual',
        }))
        setFlightMsg({
          type: res.configured ? 'warn' : 'warn',
          text: res.error || res.message || '暂未查到实时航班动态，可使用下方链接查看',
        })
      }
    } catch (err) {
      setFlightMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '查询航班失败',
      })
    } finally {
      setFlightLoading(false)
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

    const cleanCode = flightCode.trim().toUpperCase().replace(/\s+/g, '')
    const finalFlight: FlightInfo | undefined =
      isTransitForm && transitType === 'flight' && (flightInfo || cleanCode)
        ? {
            ...(flightInfo || { status: 'scheduled', source: 'manual' }),
            flightNumber: cleanCode || flightInfo?.flightNumber || extractFlightCode(title),
          }
        : undefined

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
      flight: finalFlight,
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

          {isTransitForm && transitType === 'flight' && (() => {
            const alertMeta = getFlightAlertMeta(flightInfo || undefined)
            const codeForLinks = (flightCode || extractFlightCode(title)).trim()
            const trackers = codeForLinks ? buildFlightTrackerUrls(codeForLinks) : null
            return (
              <div className="flight-card">
                <div className="flight-card-head">
                  <span style={{ fontWeight: 600, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    ✈ 航班实时动态与预警
                    {flightInfo && (
                      <span
                        className="flight-status-pill"
                        style={{
                          background: alertMeta.bg,
                          color: alertMeta.color,
                          borderColor: alertMeta.border,
                        }}
                      >
                        {alertMeta.severity === 'warn' || alertMeta.severity === 'danger' ? (
                          <AlertTriangle size={10.5} />
                        ) : null}
                        {alertMeta.label}
                      </span>
                    )}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="input"
                    style={{ height: 34, fontSize: 12.5, flex: 1 }}
                    value={flightCode}
                    onChange={(e) => setFlightCode(e.target.value.toUpperCase())}
                    placeholder="输入航班号，如 NH968 / MU575"
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ height: 34, flexShrink: 0 }}
                    disabled={flightLoading}
                    onClick={handleLookupFlight}
                  >
                    {flightLoading ? <Loader2 size={13} className="ai-spin" /> : <RefreshCw size={13} />}
                    查询实时
                  </button>
                </div>

                {flightMsg && (
                  <div
                    style={{
                      fontSize: 11.5,
                      color:
                        flightMsg.type === 'err'
                          ? 'var(--color-danger, #dc2626)'
                          : flightMsg.type === 'warn'
                            ? '#d97706'
                            : 'var(--accent-pine)',
                    }}
                  >
                    {flightMsg.text}
                  </div>
                )}

                <div className="form-grid-3" style={{ gap: 8 }}>
                  <div className="field">
                    <label className="field-label" style={{ fontSize: 11 }}>状态</label>
                    <select
                      className="select"
                      style={{ height: 32, fontSize: 12 }}
                      value={flightInfo?.status || 'scheduled'}
                      onChange={(e) =>
                        setFlightInfo((prev) => ({
                          ...(prev || { flightNumber: flightCode || extractFlightCode(title) }),
                          status: e.target.value as FlightAlertStatus,
                          source: prev?.source || 'manual',
                        }))
                      }
                    >
                      {FLIGHT_STATUS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label className="field-label" style={{ fontSize: 11 }}>延误分钟</label>
                    <input
                      className="input tabular-nums"
                      type="number"
                      min={0}
                      style={{ height: 32, fontSize: 12 }}
                      value={flightInfo?.delayMinutes || 0}
                      onChange={(e) =>
                        setFlightInfo((prev) => ({
                          ...(prev || {
                            flightNumber: flightCode || extractFlightCode(title),
                            status: 'scheduled',
                          }),
                          delayMinutes: Math.max(0, Number(e.target.value) || 0),
                          status:
                            Math.max(0, Number(e.target.value) || 0) >= 15 &&
                            (!prev || prev.status === 'scheduled')
                              ? 'delayed'
                              : prev?.status || 'scheduled',
                        }))
                      }
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" style={{ fontSize: 11 }}>航站楼 / 登机口</label>
                    <input
                      className="input"
                      style={{ height: 32, fontSize: 12 }}
                      value={flightInfo?.depTerminal || ''}
                      onChange={(e) =>
                        setFlightInfo((prev) => ({
                          ...(prev || {
                            flightNumber: flightCode || extractFlightCode(title),
                            status: 'scheduled',
                          }),
                          depTerminal: e.target.value,
                        }))
                      }
                      placeholder="如 T1 / G12"
                    />
                  </div>
                </div>

                {trackers && (
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11 }}>
                    <a href={trackers.flightradar24} target="_blank" rel="noreferrer" className="flight-link">
                      Flightradar24 <ExternalLink size={10} />
                    </a>
                    <a href={trackers.flightaware} target="_blank" rel="noreferrer" className="flight-link">
                      FlightAware <ExternalLink size={10} />
                    </a>
                    <a href={trackers.google} target="_blank" rel="noreferrer" className="flight-link">
                      Google 航班动态 <ExternalLink size={10} />
                    </a>
                  </div>
                )}
              </div>
            )
          })()}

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
