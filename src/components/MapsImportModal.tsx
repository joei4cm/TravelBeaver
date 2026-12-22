import { useRef, useState } from 'react'
import { FileJson, Link2, MapPin, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { CURATED_TEMPLATES } from '../data/seedTrips'
import type { ImportedPlaceDraft, TravelStop, Trip } from '../types/travel'
import { CATEGORY_META } from '../utils/format'
import {
  buildOptimizedStops,
  parseGeoJsonOrCsv,
  parseGoogleMapsText,
} from '../utils/mapsParser'

interface MapsImportModalProps {
  open: boolean
  activeTrip: Trip
  onClose: () => void
  onAppendStops: (stops: TravelStop[], extraDaysNeeded: number) => void
  onCreateTripFromImport: (title: string, region: string, days: number, coverImage: string, stops: TravelStop[]) => void
}

const SAMPLE_PASTE = `https://www.google.com/maps/place/Kinkaku-ji/@35.03937,135.7292431,17z
https://www.google.com/maps/place/Ryoan-ji/@35.03448,135.71825,17z
https://www.google.com/maps/place/Kyoto+Imperial+Palace/@35.0254,135.7621,16z
锦市场美食散步, 35.0050, 135.7649`

export function MapsImportModal({
  open,
  activeTrip,
  onClose,
  onAppendStops,
  onCreateTripFromImport,
}: MapsImportModalProps) {
  const [tab, setTab] = useState<'paste' | 'file' | 'template'>('paste')
  const [rawText, setRawText] = useState(SAMPLE_PASTE)
  const [drafts, setDrafts] = useState<ImportedPlaceDraft[]>([])
  const [targetMode, setTargetMode] = useState<'append' | 'new'>('append')
  const [newTitle, setNewTitle] = useState('Google Maps 精选行程')
  const [newRegion, setNewRegion] = useState('自定义目的地')
  const [planDays, setPlanDays] = useState(2)
  const [parseNote, setParseNote] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  if (!open) return null

  function handleParseText() {
    const parsed = parseGoogleMapsText(rawText)
    if (!parsed.length) {
      setParseNote('未识别到有效坐标或 Google Maps 链接，请参考示例格式。')
      return
    }
    setDrafts(parsed)
    setParseNote(`成功解析 ${parsed.length} 个 Google Maps 地点，已准备好智能排期。`)
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    const parsed = parseGeoJsonOrCsv(text, file.name)
    if (!parsed.length) {
      setParseNote(`无法从「${file.name}」解析地点，请确认是 Google Takeout GeoJSON 或 CSV。`)
      return
    }
    setDrafts(parsed)
    setParseNote(`已从「${file.name}」导入 ${parsed.length} 个地点。`)
    e.target.value = ''
  }

  function handlePickTemplate(tplId: string) {
    const tpl = CURATED_TEMPLATES.find((t) => t.id === tplId)
    if (!tpl) return
    setDrafts(tpl.places)
    setNewTitle(tpl.name)
    setNewRegion(tpl.region)
    setPlanDays(tpl.days)
    setTargetMode('new')
    setParseNote(`已加载「${tpl.name}」共 ${tpl.places.length} 个地点，点击下方即可生成行程。`)
  }

  function handleConfirm() {
    if (!drafts.length) return
    if (targetMode === 'append') {
      const optimized = buildOptimizedStops(drafts, Math.min(planDays, activeTrip.days), activeTrip.currency, 0)
      onAppendStops(optimized, Math.max(0, planDays - activeTrip.days))
    } else {
      const optimized = buildOptimizedStops(drafts, planDays, activeTrip.currency, 0)
      onCreateTripFromImport(
        newTitle.trim() || '新旅行计划',
        newRegion.trim() || '探索中',
        planDays,
        './images/kyoto-cover.jpg',
        optimized,
      )
    }
    setDrafts([])
    setParseNote('')
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">导入 Google Maps 地点并智能排期</h2>
            <p className="modal-sub">
              粘贴地图链接、上传 Google Takeout GeoJSON/CSV，或直接从精选目的地模板创建旅行计划
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭导入窗口">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="import-tabs">
            <button
              className={`import-tab ${tab === 'paste' ? 'active' : ''}`}
              onClick={() => setTab('paste')}
            >
              <Link2 size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
              粘贴链接 / 坐标
            </button>
            <button
              className={`import-tab ${tab === 'file' ? 'active' : ''}`}
              onClick={() => setTab('file')}
            >
              <FileJson size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
              GeoJSON / CSV 文件
            </button>
            <button
              className={`import-tab ${tab === 'template' ? 'active' : ''}`}
              onClick={() => setTab('template')}
            >
              <Sparkles size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
              精选地点模板
            </button>
          </div>

          {tab === 'paste' && (
            <div className="field">
              <label className="field-label">粘贴 Google Maps 分享链接或坐标（每行一个）</label>
              <textarea
                id="maps-paste-input"
                className="textarea"
                style={{ minHeight: 118, fontFamily: 'ui-monospace, monospace', fontSize: 12 }}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="https://www.google.com/maps/place/..."
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <span className="field-hint">
                  支持 <code>/place/名称/@lat,lng</code>、<code>?q=lat,lng</code> 或 <code>地点名, 纬度, 经度</code>
                </span>
                <button
                  id="btn-parse-maps-links"
                  className="btn btn-ink btn-sm"
                  onClick={handleParseText}
                >
                  <Sparkles size={13} /> 识别地点
                </button>
              </div>
            </div>
          )}

          {tab === 'file' && (
            <div
              className="upload-dropzone"
              style={{ marginBottom: 0, cursor: 'pointer' }}
              onClick={() => fileRef.current?.click()}
            >
              <div className="upload-info">
                <div className="upload-icon-circle">
                  <Upload size={22} />
                </div>
                <div>
                  <div style={{ fontWeight: 600 }}>点击选择 Google Takeout 收藏地点文件</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    支持 Saved Places.json / GeoJSON 或 CSV（名称, 纬度, 经度, 备注）
                  </div>
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm">
                浏览文件
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,.geojson,.csv,.txt"
                hidden
                onChange={handleFileChange}
              />
            </div>
          )}

          {tab === 'template' && (
            <div className="form-grid-2">
              {CURATED_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  onClick={() => handlePickTemplate(tpl.id)}
                  style={{
                    textAlign: 'left',
                    borderRadius: 'var(--radius-lg)',
                    overflow: 'hidden',
                    border: '1px solid var(--border-default)',
                    background: 'var(--bg-surface)',
                    transition: 'transform 160ms ease, box-shadow 160ms ease',
                  }}
                >
                  <img
                    src={tpl.coverImage}
                    alt={tpl.name}
                    style={{ width: '100%', height: 112, objectFit: 'cover' }}
                  />
                  <div style={{ padding: 12 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{tpl.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>
                      {tpl.description}
                    </div>
                    <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--accent-terracotta)', fontWeight: 600 }}>
                      加载 {tpl.places.length} 处地点 →
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {parseNote && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 'var(--radius-sm)',
                background: drafts.length ? 'var(--accent-pine-soft)' : 'var(--accent-terracotta-soft)',
                color: drafts.length ? 'var(--accent-pine)' : '#9c422c',
                fontSize: 12.5,
                fontWeight: 500,
              }}
            >
              {parseNote}
            </div>
          )}

          {drafts.length > 0 && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  待生成地点清单 ({drafts.length})
                </div>
                <div style={{ maxHeight: 190, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {drafts.map((d) => (
                    <div className="preview-place-row" key={d.id}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <MapPin size={15} style={{ color: 'var(--accent-terracotta)', flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{d.title}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }} className="tabular-nums">
                            {d.lat.toFixed(4)}, {d.lng.toFixed(4)}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className={`badge ${CATEGORY_META[d.category].bgClass}`}>
                          {CATEGORY_META[d.category].label}
                        </span>
                        <button
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => setDrafts((prev) => prev.filter((x) => x.id !== d.id))}
                          aria-label="移除该地点"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div
                style={{
                  padding: 14,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13 }}>
                    <input
                      type="radio"
                      checked={targetMode === 'append'}
                      onChange={() => setTargetMode('append')}
                    />
                    智能追加到当前行程（{activeTrip.title}）
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13 }}>
                    <input
                      type="radio"
                      checked={targetMode === 'new'}
                      onChange={() => setTargetMode('new')}
                    />
                    据此创建全新旅行计划
                  </label>
                </div>

                <div className="form-grid-3">
                  <div className="field">
                    <label className="field-label">分配天数</label>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={14}
                      value={planDays}
                      onChange={(e) => setPlanDays(Math.max(1, Number(e.target.value) || 1))}
                    />
                  </div>
                  {targetMode === 'new' && (
                    <>
                      <div className="field">
                        <label className="field-label">新行程名称</label>
                        <input
                          className="input"
                          value={newTitle}
                          onChange={(e) => setNewTitle(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label className="field-label">目的地</label>
                        <input
                          className="input"
                          value={newRegion}
                          onChange={(e) => setNewRegion(e.target.value)}
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button
            id="btn-confirm-maps-import"
            className="btn btn-primary"
            disabled={!drafts.length}
            onClick={handleConfirm}
          >
            <Sparkles size={14} /> 智能排序并生成行程 ({drafts.length})
          </button>
        </div>
      </div>
    </div>
  )
}
