import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Lightbulb,
  Loader2,
  MapPinPlus,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { Trip } from '../types/travel'
import {
  fetchAiConfigStatus,
  runGroundedAiPlanner,
  type AiConfigState,
  type AiPlanResult,
} from '../utils/aiPlanner'
import { CATEGORY_META } from '../utils/format'

import type { AppLang } from '../utils/i18n'

interface AiAssistantDrawerProps {
  activeTrip: Trip
  lang?: AppLang
  onOpenSettings: () => void
  onCreateTrip: (trip: Trip) => void
  onApplyChanges: (changes: NonNullable<AiPlanResult['changes']>) => void
}

interface ChatEntry {
  id: string
  role: 'user' | 'assistant'
  text: string
  plan?: AiPlanResult
  applied?: boolean
  error?: boolean
}

const STARTER_PROMPTS = [
  '帮我在小樽加两家高分海鲜店',
  '帮我新建一个东京 4 日咖啡与美术馆行程',
  '把当前行程节奏调整得更轻松合理',
]

export function AiAssistantDrawer({
  activeTrip,
  lang = 'zh-CN',
  onOpenSettings,
  onCreateTrip,
  onApplyChanges,
}: AiAssistantDrawerProps) {
  const aiName = lang === 'en' ? 'Benny' : lang === 'ja' ? 'ビーちゃん' : '小狸'
  const aiFullTitle =
    lang === 'en'
      ? 'Benny · AI Trip Planner'
      : lang === 'ja'
        ? 'ビーちゃん · AI プランナー'
        : '小狸 · AI 规划助手'
  const [open, setOpen] = useState(false)
  const [config, setConfig] = useState<AiConfigState | null>(null)
  const [input, setInput] = useState('')
  const [mode, setMode] = useState<'auto' | 'create_trip'>('auto')
  const [loading, setLoading] = useState(false)
  const [stage, setStage] = useState('')
  const [entries, setEntries] = useState<ChatEntry[]>([])
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    fetchAiConfigStatus().then(setConfig)
  }, [open])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [entries, loading])

  async function sendPrompt(text?: string, overrideMode?: 'auto' | 'create_trip') {
    const q = (text ?? input).trim()
    if (!q || loading) return
    setInput('')
    const userMsg: ChatEntry = { id: `u-${Date.now()}`, role: 'user', text: q }
    setEntries((prev) => [...prev, userMsg])
    setLoading(true)
    setStage('正在连接模型代理…')
    try {
      const result = await runGroundedAiPlanner(
        q,
        activeTrip,
        (s) => setStage(s),
        overrideMode ?? mode,
      )
      setEntries((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: result.reply,
          plan: result,
        },
      ])
    } catch (err) {
      setEntries((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : '请求失败，请检查模型配置后重试。',
          error: true,
        },
      ])
    } finally {
      setLoading(false)
      setStage('')
    }
  }

  function handleApply(entryId: string, plan: AiPlanResult) {
    if (plan.action === 'create_trip' && plan.newTrip) {
      onCreateTrip(plan.newTrip)
      setEntries((prev) => prev.map((e) => (e.id === entryId ? { ...e, applied: true } : e)))
      return
    }
    if (plan.action === 'update_trip' && plan.changes?.length) {
      onApplyChanges(plan.changes)
      setEntries((prev) => prev.map((e) => (e.id === entryId ? { ...e, applied: true } : e)))
    }
  }

  return (
    <>
      {/* Floating trigger button */}
      {!open && (
        <button
          type="button"
          className="ai-fab"
          onClick={() => setOpen(true)}
          aria-label={`打开${aiFullTitle}`}
        >
          <Sparkles size={16} />
          <span>{aiName}</span>
        </button>
      )}

      {/* Slide-over drawer */}
      {open && (
        <div className="ai-drawer" role="dialog" aria-label={aiFullTitle}>
          <div className="ai-drawer-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--accent-terracotta-soft)',
                  color: 'var(--accent-terracotta)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Sparkles size={15} />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14, lineHeight: 1.2 }}>{aiFullTitle}</div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                  {config?.configured
                    ? lang === 'en'
                      ? `${config.model} · Live map grounding`
                      : `${config.model} · 实时地图校准`
                    : lang === 'en'
                      ? 'Configure a model first'
                      : '需先配置大模型'}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="icon-btn"
                title="配置大模型"
                onClick={onOpenSettings}
              >
                <Settings2 size={16} />
              </button>
              <button
                type="button"
                className="icon-btn"
                title="关闭"
                onClick={() => setOpen(false)}
              >
                <X size={17} />
              </button>
            </div>
          </div>

          <div className="ai-drawer-body" ref={listRef}>
            {!config?.configured ? (
              <div className="ai-empty">
                <Sparkles size={24} style={{ color: 'var(--accent-terracotta)' }} />
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {lang === 'en' ? `Connect a model for ${aiName}` : `为${aiName}接入你的大模型`}
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', lineHeight: 1.55 }}>
                  支持 DeepSeek、Gemini、OpenAI、通义千问等。所有请求均经 Cloudflare Worker 代理，并结合实时 Google Places 地点数据生成可一键应用的方案。
                </p>
                <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
                  <Settings2 size={14} /> 去配置模型
                </button>
              </div>
            ) : entries.length === 0 ? (
              <div className="ai-empty" style={{ paddingTop: 28 }}>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 16, fontWeight: 500 }}>
                  {lang === 'en'
                    ? `Hi, I'm Benny — how shall we plan?`
                    : lang === 'ja'
                      ? 'こんにちは、ビーちゃんです！旅の計画をお手伝いします'
                      : '嗨，我是小狸 — 告诉我你想怎么调整或新建行程'}
                </div>
                <p style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  我会先联网查真实地点与评分，生成预览后由你确认应用。
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7, width: '100%', marginTop: 6 }}>
                  {STARTER_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ justifyContent: 'space-between', textAlign: 'left', height: 'auto', padding: '8px 12px' }}
                      onClick={() => sendPrompt(p)}
                    >
                      <span>{p}</span>
                      <ArrowRight size={13} style={{ flexShrink: 0, opacity: 0.55 }} />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              entries.map((entry) => (
                <div
                  key={entry.id}
                  className={`ai-msg ${entry.role === 'user' ? 'user' : 'assistant'} ${entry.error ? 'error' : ''}`}
                >
                  <div className="ai-msg-text">{entry.text}</div>

                  {entry.plan && entry.plan.searchedPlacesCount > 0 && (
                    <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 6 }}>
                      已联网校准 {entry.plan.searchedPlacesCount} 个真实地点
                    </div>
                  )}

                  {/* Structured Experience: 亮点 / 提醒 / 游玩建议 */}
                  {entry.plan?.experience && (
                    <div className="ai-experience-card">
                      {entry.plan.experience.highlights && entry.plan.experience.highlights.length > 0 && (
                        <div className="ai-exp-section highlight">
                          <div className="ai-exp-head">
                            <Sparkles size={12} /> 亮点
                          </div>
                          <ul>
                            {entry.plan.experience.highlights.map((h, i) => (
                              <li key={i}>{h}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {entry.plan.experience.warnings && entry.plan.experience.warnings.length > 0 && (
                        <div className="ai-exp-section warning">
                          <div className="ai-exp-head">
                            <AlertTriangle size={12} /> 提醒
                          </div>
                          <ul>
                            {entry.plan.experience.warnings.map((w, i) => (
                              <li key={i}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {entry.plan.experience.tips && entry.plan.experience.tips.length > 0 && (
                        <div className="ai-exp-section tip">
                          <div className="ai-exp-head">
                            <Lightbulb size={12} /> 游玩建议
                          </div>
                          <ul>
                            {entry.plan.experience.tips.map((t, i) => (
                              <li key={i}>{t}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Preview Card: New Trip */}
                  {entry.plan?.action === 'create_trip' && entry.plan.newTrip && (
                    <div className="ai-preview-card">
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        新建行程：{entry.plan.newTrip.title}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        {entry.plan.newTrip.region} · {entry.plan.newTrip.startDate} · {entry.plan.newTrip.days} 天 · {entry.plan.newTrip.stops.length} 个地点
                      </div>
                      <div className="ai-preview-list">
                        {entry.plan.newTrip.stops.slice(0, 6).map((s) => (
                          <div key={s.id} className="ai-preview-row">
                            <span className="tabular-nums" style={{ color: 'var(--ink-muted)', width: 34, flexShrink: 0 }}>
                              D{s.dayIndex + 1}
                            </span>
                            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {s.title}
                            </span>
                            <span className={`badge ${CATEGORY_META[s.category].bgClass}`} style={{ fontSize: 10 }}>
                              {CATEGORY_META[s.category].label}
                            </span>
                          </div>
                        ))}
                        {entry.plan.newTrip.stops.length > 6 && (
                          <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                            …等共 {entry.plan.newTrip.stops.length} 个节点
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={entry.applied}
                        style={{ width: '100%', marginTop: 6 }}
                        onClick={() => handleApply(entry.id, entry.plan!)}
                      >
                        {entry.applied ? (
                          <>
                            <Check size={14} /> 已创建并切换
                          </>
                        ) : (
                          '确认创建并切换'
                        )}
                      </button>
                    </div>
                  )}

                  {/* Preview Card: Update Active Trip */}
                  {entry.plan?.action === 'update_trip' && entry.plan.changes && entry.plan.changes.length > 0 && (
                    <div className="ai-preview-card">
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        拟变更 {entry.plan.changes.length} 项
                      </div>
                      <div className="ai-preview-list">
                        {entry.plan.changes.map((ch, idx) => (
                          <div key={idx} className="ai-preview-row">
                            {ch.type === 'add_stop' && (
                              <>
                                <MapPinPlus size={13} style={{ color: 'var(--accent-pine)', flexShrink: 0 }} />
                                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  新增 {ch.place.title}
                                </span>
                                <span style={{ fontSize: 11, color: 'var(--ink-muted)', flexShrink: 0 }}>
                                  {ch.dayIndex < 0 ? '想去清单' : `D${ch.dayIndex + 1} ${ch.startTime}`}
                                </span>
                              </>
                            )}
                            {ch.type === 'update_stop' && (
                              <>
                                <Check size={13} style={{ color: 'var(--accent-terracotta)', flexShrink: 0 }} />
                                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  修改 {ch.title}
                                </span>
                                <span style={{ fontSize: 11, color: 'var(--ink-muted)', flexShrink: 0 }}>
                                  {ch.summary}
                                </span>
                              </>
                            )}
                            {ch.type === 'move_stop' && (
                              <>
                                <ArrowRight size={13} style={{ color: 'var(--accent-terracotta)', flexShrink: 0 }} />
                                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  移动 {ch.title}
                                </span>
                                <span style={{ fontSize: 11, color: 'var(--ink-muted)', flexShrink: 0 }}>
                                  → {ch.targetDayIndex < 0 ? '想去清单' : `D${ch.targetDayIndex + 1}`}
                                </span>
                              </>
                            )}
                            {ch.type === 'remove_stop' && (
                              <>
                                <Trash2 size={13} style={{ color: 'var(--color-danger, #a32e22)', flexShrink: 0 }} />
                                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  移除 {ch.title}
                                </span>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={entry.applied}
                        style={{ width: '100%', marginTop: 6 }}
                        onClick={() => handleApply(entry.id, entry.plan!)}
                      >
                        {entry.applied ? (
                          <>
                            <Check size={14} /> 已应用到当前行程
                          </>
                        ) : (
                          '确认应用变更'
                        )}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}

            {loading && (
              <div className="ai-msg assistant" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Loader2 size={14} className="ai-spin" />
                <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  {stage || '正在思考…'}
                </span>
              </div>
            )}
          </div>

          <div className="ai-mode-bar" role="group" aria-label="规划模式">
            <button
              type="button"
              className={`ai-mode-chip ${mode === 'auto' ? 'active' : ''}`}
              onClick={() => setMode('auto')}
            >
              智能调整
            </button>
            <button
              type="button"
              className={`ai-mode-chip ${mode === 'create_trip' ? 'active' : ''}`}
              onClick={() => setMode('create_trip')}
            >
              直接创建新行程
            </button>
          </div>

          <form
            className="ai-drawer-input"
            onSubmit={(e) => {
              e.preventDefault()
              sendPrompt()
            }}
          >
            <textarea
              className="input ai-textarea"
              rows={2}
              value={input}
              disabled={loading || !config?.configured}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  sendPrompt()
                }
              }}
              placeholder={
                config?.configured
                  ? mode === 'create_trip'
                    ? '输入目的地、天数或直接粘贴详细日程，小狸直接帮你创建新行程（Shift+Enter 换行）…'
                    : lang === 'en'
                      ? `Ask Benny to update "${activeTrip.title}" or plan a new trip…`
                      : `对「${activeTrip.title}」提需求，或让${aiName}新建行程（Shift+Enter 换行）…`
                  : lang === 'en'
                    ? 'Click the settings icon above to configure a model…'
                    : '请先点击右上角设置图标配置模型…'
              }
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={loading || !input.trim() || !config?.configured}
              style={{ height: 38, padding: '0 12px', flexShrink: 0, alignSelf: 'flex-end' }}
              aria-label="发送"
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      )}
    </>
  )
}
