import { useRef, useState } from 'react'
import {
  Check,
  ExternalLink,
  FileJson,
  Link2,
  MapPin,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { CURATED_TEMPLATES } from '../data/seedTrips'
import type { ImportedPlaceDraft, TravelStop, Trip } from '../types/travel'
import { CATEGORY_META } from '../utils/format'
import { loadGoogleMapsApiKey, searchGooglePlacesLive } from '../utils/googleMapsApi'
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
  onCreateTripFromImport: (
    title: string,
    region: string,
    days: number,
    coverImage: string,
    stops: TravelStop[],
  ) => void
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
  const [tab, setTab] = useState<'google_search' | 'file' | 'paste' | 'template'>('google_search')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<(ImportedPlaceDraft & { rating?: number })[]>([])
  const [searching, setSearching] = useState(false)
  const [rawText, setRawText] = useState(SAMPLE_PASTE)
  const [drafts, setDrafts] = useState<ImportedPlaceDraft[]>([])
  const [targetMode, setTargetMode] = useState<'append' | 'new'>('append')
  const [newTitle, setNewTitle] = useState('Google Maps 精选行程')
  const [newRegion, setNewRegion] = useState('自定义目的地')
  const [planDays, setPlanDays] = useState(2)
  const [parseNote, setParseNote] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  if (!open) return null

  const hasGoogleKey = Boolean(loadGoogleMapsApiKey())

  const centerLat = activeTrip.stops.length
    ? activeTrip.stops.reduce((s, x) => s + x.lat, 0) / activeTrip.stops.length
    : 35.004
  const centerLng = activeTrip.stops.length
    ? activeTrip.stops.reduce((s, x) => s + x.lng, 0) / activeTrip.stops.length
    : 135.768

  async function handleGoogleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!searchQuery.trim()) return
    setSearching(true)
    setParseNote('')
    const hits = await searchGooglePlacesLive(searchQuery.trim(), centerLat, centerLng)
    setSearching(false)
    if (!hits.length) {
      setParseNote(
        hasGoogleKey
          ? '未检索到匹配地点，请换个关键词试试。'
          : '尚未检测到 VITE_GOOGLE_MAPS_API_KEY，请在「偏好设置」填写或重新构建部署。',
      )
      setSearchResults([])
      return
    }
    setSearchResults(
      hits.map((h) => ({
        id: h.id,
        title: h.title,
        lat: h.lat,
        lng: h.lng,
        address: h.address,
        category: h.category,
        notes: h.notes,
        rating: h.rating,
        durationMinutes: h.category === 'food' ? 75 : 90,
        source: 'google_maps',
        googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${h.lat},${h.lng}`,
      })),
    )
    setParseNote(`Google Maps 找到 ${hits.length} 处地点，勾选即可加入待生成清单。`)
  }

  function toggleSearchDraft(item: ImportedPlaceDraft) {
    setDrafts((prev) =>
      prev.some((d) => d.id === item.id)
        ? prev.filter((d) => d.id !== item.id)
        : [...prev, item],
    )
  }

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
      setParseNote(
        `无法从「${file.name}」解析地点，请确认是 Google Takeout Saved Places.json、My Maps .kml 或 CSV。`,
      )
      return
    }
    setDrafts(parsed)
    setParseNote(`已从「${file.name}」成功导入 ${parsed.length} 个地点！`)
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
      const optimized = buildOptimizedStops(
        drafts,
        Math.min(planDays, activeTrip.days),
        activeTrip.currency,
        0,
      )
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
    setSearchResults([])
    setParseNote('')
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">导入 Google Maps 地点并智能排期</h2>
            <p className="modal-sub">
              支持 Google Places 实时搜选、Google 账号 Takeout / My Maps KML 导入、粘贴链接或模板创建
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭导入窗口">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="import-tabs">
            <button
              className={`import-tab ${tab === 'google_search' ? 'active' : ''}`}
              onClick={() => setTab('google_search')}
            >
              <Search size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
              Google 搜选
            </button>
            <button
              className={`import-tab ${tab === 'file' ? 'active' : ''}`}
              onClick={() => setTab('file')}
            >
              <FileJson size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
              账号收藏导入
            </button>
            <button
              className={`import-tab ${tab === 'paste' ? 'active' : ''}`}
              onClick={() => setTab('paste')}
            >
              <Link2 size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
              粘贴链接
            </button>
            <button
              className={`import-tab ${tab === 'template' ? 'active' : ''}`}
              onClick={() => setTab('template')}
            >
              <Sparkles size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
              精选模板
            </button>
          </div>

          {tab === 'google_search' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <form onSubmit={handleGoogleSearch} style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索你想去的餐厅、景点、咖啡馆（如：京都 抹茶 甜品 / 巴黎 左岸 咖啡）"
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  style={{ height: 38, padding: '0 16px' }}
                  disabled={searching}
                >
                  <Search size={14} /> {searching ? '搜索中…' : 'Google 搜索'}
                </button>
              </form>

              {!hasGoogleKey && (
                <div className="field-hint">
                  提示：需要配置 <code>VITE_GOOGLE_MAPS_API_KEY</code>（或在「偏好设置」填写 Key）才能调用 Google Places API 实时搜选。
                </div>
              )}

              {searchResults.length > 0 && (
                <div style={{ maxHeight: 210, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {searchResults.map((item) => {
                    const checked = drafts.some((d) => d.id === item.id)
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="preview-place-row"
                        onClick={() => toggleSearchDraft(item)}
                        style={{
                          cursor: 'pointer',
                          textAlign: 'left',
                          borderColor: checked ? 'var(--accent-terracotta)' : 'var(--border-subtle)',
                          background: checked ? 'var(--accent-terracotta-soft)' : 'var(--bg-canvas)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          <span
                            style={{
                              width: 20,
                              height: 20,
                              borderRadius: 6,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: checked ? 'var(--accent-terracotta)' : 'var(--bg-surface-elevated)',
                              border: checked ? 'none' : '1px solid var(--border-default)',
                              color: '#fff',
                              flexShrink: 0,
                            }}
                          >
                            {checked && <Check size={13} />}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>{item.title}</div>
                            <div
                              style={{
                                fontSize: 11.5,
                                color: 'var(--ink-muted)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                maxWidth: 440,
                              }}
                            >
                              {item.address || `${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}`}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          {item.rating && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12, color: '#B87D3B', fontWeight: 600 }}>
                              <Star size={12} fill="#B87D3B" /> {item.rating}
                            </span>
                          )}
                          <span className={`badge ${CATEGORY_META[item.category].bgClass}`}>
                            {CATEGORY_META[item.category].label}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'file' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12,
                  color: 'var(--ink-secondary)',
                  lineHeight: 1.6,
                }}
              >
                <div style={{ fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 4 }}>
                  如何从我的 Google 账号导入私人收藏夹？
                </div>
                由于 Google 官方暂未开放直接读取私人收藏列表（Saved Lists）的 OAuth API，你只需 2 步即可一键导入：
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                  <a
                    href="https://takeout.google.com/settings/takeout/custom/maps"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    1. Google Takeout 导出收藏 JSON <ExternalLink size={12} />
                  </a>
                  <a
                    href="https://www.google.com/mymaps"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    或从 Google My Maps 导出 KML <ExternalLink size={12} />
                  </a>
                  <a
                    href="https://www.google.com/maps/contrib/"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-ghost btn-sm"
                  >
                    查看我的地图贡献 <ExternalLink size={12} />
                  </a>
                </div>
              </div>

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
                    <div style={{ fontWeight: 600 }}>2. 点击上传或拖入导出的地点文件</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      支持 <code>Saved Places.json</code> / GeoJSON、My Maps <code>.kml</code> 与 CSV
                    </div>
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm">
                  选择文件
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,.geojson,.kml,.csv,.txt"
                  hidden
                  onChange={handleFileChange}
                />
              </div>
            </div>
          )}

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
                background: drafts.length || searchResults.length ? 'var(--accent-pine-soft)' : 'var(--accent-terracotta-soft)',
                color: drafts.length || searchResults.length ? 'var(--accent-pine)' : '#9c422c',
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
                  已选待生成地点清单 ({drafts.length})
                </div>
                <div style={{ maxHeight: 165, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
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
