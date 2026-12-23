import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Monitor,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import type { Trip } from '../types/travel'
import {
  deleteAiConfig,
  fetchAiConfigStatus,
  fetchModelsCatalog,
  pollCopilotDeviceFlow,
  saveAiConfig,
  startCopilotDeviceFlow,
  type AiConfigState,
  type CatalogProvider,
  type CopilotDeviceStart,
} from '../utils/aiPlanner'
import { LANG_LABELS, MESSAGES, type AppLang } from '../utils/i18n'
import {
  ACCENT_PRESETS,
  loadAccentId,
  loadThemeMode,
  saveAccentId,
  saveThemeMode,
  type AccentId,
  type ThemeMode,
} from '../utils/theme'

interface SettingsModalProps {
  open: boolean
  lang: AppLang
  trips: Trip[]
  onClose: () => void
  onChangeLang: (lang: AppLang) => void
  onSaved: () => void
  onImportBackup: (trips: Trip[]) => void
  onResetDemo: () => void
}

function formatCtx(tokens: number): string {
  if (!tokens) return ''
  if (tokens >= 1000000) return `${(tokens / 1000000).toFixed(1).replace(/\.0$/, '')}M`
  if (tokens >= 1000) return `${Math.round(tokens / 1000)}K`
  return String(tokens)
}

export function SettingsModal({
  open,
  lang,
  trips,
  onClose,
  onChangeLang,
  onSaved,
  onImportBackup,
  onResetDemo,
}: SettingsModalProps) {
  const [aiStatus, setAiStatus] = useState<AiConfigState | null>(null)
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode())
  const [accentId, setAccentId] = useState<AccentId>(() => loadAccentId())
  const [catalog, setCatalog] = useState<CatalogProvider[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState('')

  const [providerFilter, setProviderFilter] = useState('')
  const [selectedProviderId, setSelectedProviderId] = useState('github-copilot')
  const [selectedModelId, setSelectedModelId] = useState('gpt-4o')
  const [customBaseUrl, setCustomBaseUrl] = useState('https://api.githubcopilot.com')
  const [aiApiKey, setAiApiKey] = useState('')
  const [aiSaving, setAiSaving] = useState(false)
  const [aiMsg, setAiMsg] = useState<{ text: string; type: 'ok' | 'err' } | null>(null)

  // GitHub Copilot OAuth Device Flow state
  const [deviceFlow, setDeviceFlow] = useState<CopilotDeviceStart | null>(null)
  const [deviceStarting, setDeviceStarting] = useState(false)
  const [deviceCopied, setDeviceCopied] = useState(false)
  const pollTimerRef = useRef<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const t = MESSAGES[lang]

  function stopPolling() {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }

  useEffect(() => {
    if (!open) {
      stopPolling()
      setDeviceFlow(null)
      return
    }
    setAiMsg(null)
    setCatalogError('')

    fetchAiConfigStatus().then((st) => {
      setAiStatus(st)
      if (st.configured) {
        setSelectedProviderId(st.provider)
        setSelectedModelId(st.model)
        setCustomBaseUrl(st.baseUrl)
        setAiApiKey('')
      }
    })

    setCatalogLoading(true)
    fetchModelsCatalog()
      .then((res) => {
        setCatalog(res.providers)
      })
      .catch((err) => {
        setCatalogError(err instanceof Error ? err.message : '无法加载 models.dev 目录')
      })
      .finally(() => setCatalogLoading(false))

    return () => stopPolling()
  }, [open])

  const filteredProviders = useMemo(() => {
    const q = providerFilter.trim().toLowerCase()
    if (!q) return catalog
    return catalog.filter(
      (p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q),
    )
  }, [catalog, providerFilter])

  const activeProvider = useMemo(
    () => catalog.find((p) => p.id === selectedProviderId) || null,
    [catalog, selectedProviderId],
  )

  const activeModelMeta = useMemo(
    () => activeProvider?.models.find((m) => m.id === selectedModelId) || null,
    [activeProvider, selectedModelId],
  )

  const isCopilot = selectedProviderId === 'github-copilot'
  const isCopilotConnected =
    aiStatus?.configured && aiStatus.provider === 'github-copilot' && aiStatus.authType === 'copilot_device'

  if (!open) return null

  function handleSelectProvider(id: string) {
    stopPolling()
    setDeviceFlow(null)
    setAiMsg(null)
    setSelectedProviderId(id)
    const found = catalog.find((p) => p.id === id)
    if (found) {
      setCustomBaseUrl(found.api || '')
      if (found.models.length > 0) {
        setSelectedModelId(found.models[0].id)
      }
    }
  }

  async function handleStartCopilotAuth() {
    setDeviceStarting(true)
    setAiMsg(null)
    stopPolling()
    try {
      const flow = await startCopilotDeviceFlow()
      setDeviceFlow(flow)
      setDeviceCopied(false)

      const intervalMs = Math.max(5, flow.interval || 5) * 1000
      pollTimerRef.current = window.setInterval(async () => {
        const res = await pollCopilotDeviceFlow(flow.deviceCode, selectedModelId)
        if (res.status === 'approved' && res.config) {
          stopPolling()
          setDeviceFlow(null)
          setAiStatus(res.config)
          setAiMsg({ text: 'GitHub Copilot 授权成功，令牌已 AES-256-GCM 加密保存至云端', type: 'ok' })
        } else if (res.status === 'error') {
          stopPolling()
          setDeviceFlow(null)
          setAiMsg({ text: res.error || 'Copilot 授权失败', type: 'err' })
        }
      }, intervalMs)
    } catch (err) {
      setAiMsg({ text: err instanceof Error ? err.message : '启动授权失败', type: 'err' })
    } finally {
      setDeviceStarting(false)
    }
  }

  async function handleSaveAi() {
    setAiSaving(true)
    setAiMsg(null)
    try {
      const next = await saveAiConfig({
        provider: selectedProviderId,
        npm: activeProvider?.npm || '@ai-sdk/openai-compatible',
        authType: isCopilotConnected && isCopilot ? 'copilot_device' : 'api_key',
        baseUrl: (customBaseUrl || activeProvider?.api || '').trim(),
        model: selectedModelId.trim(),
        apiKey: aiApiKey.trim(),
      })
      setAiStatus(next)
      setAiApiKey('')
      setAiMsg({
        text: `已保存 ${next.provider} / ${next.model}（AES-256-GCM 云端加密）`,
        type: 'ok',
      })
    } catch (err) {
      setAiMsg({
        text: err instanceof Error ? err.message : '保存失败',
        type: 'err',
      })
    } finally {
      setAiSaving(false)
    }
  }

  async function handleClearAi() {
    stopPolling()
    setDeviceFlow(null)
    await deleteAiConfig()
    setAiStatus({
      configured: false,
      provider: 'github-copilot',
      npm: '@ai-sdk/openai-compatible',
      authType: 'copilot_device',
      baseUrl: 'https://api.githubcopilot.com',
      model: 'gpt-4o',
      hasApiKey: false,
      storageMode: 'none',
    })
    setAiApiKey('')
    setAiMsg({ text: '已清除模型配置', type: 'ok' })
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(trips, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `TravelBeaver-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function handleRestoreJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      if (Array.isArray(parsed) && parsed.length > 0) {
        onImportBackup(parsed)
        onClose()
      }
    } catch {
      // silent fallback
    }
    e.target.value = ''
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card wide"
        style={{ maxWidth: 600 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">{t.settingsTitle}</h2>
            <p className="modal-sub">{t.settingsSub}</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t.close}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field">
            <label className="field-label">{t.settingsLang}</label>
            <div className="import-tabs">
              {(['zh-CN', 'en', 'ja'] as AppLang[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  className={`import-tab ${lang === code ? 'active' : ''}`}
                  onClick={() => onChangeLang(code)}
                >
                  {LANG_LABELS[code].label}
                </button>
              ))}
            </div>
          </div>

          {/* Appearance: Day / Night / System + Primary Accent Color (default Deep Blue) */}
          <div className="field">
            <label className="field-label">界面配色</label>
            <div className="import-tabs" style={{ marginBottom: 8 }}>
              {(
                [
                  { id: 'light', label: '白天', Icon: Sun },
                  { id: 'dark', label: '黑夜', Icon: Moon },
                  { id: 'system', label: '跟随系统', Icon: Monitor },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`import-tab ${themeMode === id ? 'active' : ''}`}
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                  onClick={() => {
                    setThemeMode(id)
                    saveThemeMode(id)
                  }}
                >
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>
            <div className="theme-swatches" role="radiogroup" aria-label="主色选择">
              {ACCENT_PRESETS.map((preset) => {
                const active = accentId === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`theme-swatch-btn ${active ? 'active' : ''}`}
                    onClick={() => {
                      setAccentId(preset.id)
                      saveAccentId(preset.id)
                    }}
                  >
                    <span className="theme-swatch-dot" style={{ background: preset.primary }}>
                      {active && <Check size={10} strokeWidth={3} />}
                    </span>
                    <span>{preset.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* AI Model Config powered by live models.dev catalog + OpenCode-aligned Copilot Device OAuth */}
          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-default)',
              display: 'flex',
              flexDirection: 'column',
              gap: 11,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5 }}>
                <Sparkles size={15} style={{ color: 'var(--accent-terracotta)' }} />
                AI 模型配置（models.dev）
              </div>
              {aiStatus?.configured && (
                <span className="badge status-done" style={{ fontSize: 10.5, gap: 4 }}>
                  <ShieldCheck size={11} />
                  {aiStatus.authType === 'copilot_device' ? 'Copilot OAuth 已连接' : '云端加密已保存'}
                </span>
              )}
            </div>

            {catalogError && (
              <div style={{ fontSize: 12, color: 'var(--color-danger, #a32e22)' }}>{catalogError}</div>
            )}

            {/* Featured quick pills from models.dev */}
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {(catalog.length > 0
                ? catalog.filter((p) => p.featured).slice(0, 8)
                : []
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`btn btn-sm ${selectedProviderId === p.id ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ height: 27, padding: '0 9px', fontSize: 11.5 }}
                  onClick={() => handleSelectProvider(p.id)}
                >
                  {p.name}
                </button>
              ))}
              {catalogLoading && (
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Loader2 size={12} className="ai-spin" /> 正在同步 models.dev 目录…
                </span>
              )}
            </div>

            {/* Full searchable provider selector */}
            <div className="form-grid-2">
              <div className="field">
                <label className="field-label">
                  服务商 {catalog.length > 0 ? `(${catalog.length})` : ''}
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {catalog.length > 0 && (
                    <input
                      className="input"
                      value={providerFilter}
                      onChange={(e) => {
                        const q = e.target.value
                        setProviderFilter(q)
                        const lower = q.trim().toLowerCase()
                        if (lower) {
                          const matches = catalog.filter(
                            (p) =>
                              p.name.toLowerCase().includes(lower) ||
                              p.id.toLowerCase().includes(lower),
                          )
                          if (
                            matches.length > 0 &&
                            !matches.some((m) => m.id === selectedProviderId)
                          ) {
                            handleSelectProvider(matches[0].id)
                          }
                        }
                      }}
                      placeholder="搜索服务商（如 copilot / openai / openrouter）"
                      style={{ height: 30, fontSize: 11.5 }}
                    />
                  )}
                  <select
                    className="select"
                    value={selectedProviderId}
                    onChange={(e) => handleSelectProvider(e.target.value)}
                    style={{ height: 34, fontSize: 12.5 }}
                  >
                    {filteredProviders.length > 0 ? (
                      filteredProviders.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.models.length})
                        </option>
                      ))
                    ) : (
                      <option value={selectedProviderId}>
                        {providerFilter.trim() ? `未找到「${providerFilter.trim()}」` : selectedProviderId}
                      </option>
                    )}
                  </select>
                </div>
              </div>

              <div className="field">
                <label className="field-label">
                  模型 {activeProvider ? `(${activeProvider.models.length})` : ''}
                </label>
                {activeProvider && activeProvider.models.length > 0 ? (
                  <select
                    className="select"
                    value={selectedModelId}
                    onChange={(e) => setSelectedModelId(e.target.value)}
                    style={{ height: 34, fontSize: 12.5 }}
                  >
                    {activeProvider.models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} {m.contextLimit ? `· ${formatCtx(m.contextLimit)}` : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="input"
                    value={selectedModelId}
                    onChange={(e) => setSelectedModelId(e.target.value)}
                    placeholder="输入模型 ID"
                    style={{ height: 34, fontSize: 12.5 }}
                  />
                )}
                {activeModelMeta && (
                  <div style={{ fontSize: 11, color: 'var(--ink-muted)', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {activeModelMeta.contextLimit > 0 && <span>{formatCtx(activeModelMeta.contextLimit)} ctx</span>}
                    {activeModelMeta.reasoning && <span>· 推理</span>}
                    {activeModelMeta.structuredOutput && <span>· JSON</span>}
                    {activeModelMeta.costInput !== null && (
                      <span>· ${activeModelMeta.costInput}/M 入</span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* OpenCode-style Auth Section: Copilot Device OAuth vs API Key */}
            {isCopilot ? (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  按 OpenCode 方式通过 **GitHub OAuth Device Flow** 连接你的 Copilot 订阅，自动换取短期会话令牌。
                </div>

                {!deviceFlow ? (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={deviceStarting}
                      onClick={handleStartCopilotAuth}
                    >
                      {deviceStarting ? <Loader2 size={13} className="ai-spin" /> : <Sparkles size={13} />}
                      {isCopilotConnected ? '重新授权 GitHub Copilot' : '连接 GitHub Copilot'}
                    </button>
                    {isCopilotConnected && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={aiSaving}
                        onClick={handleSaveAi}
                      >
                        {aiSaving ? '切换中…' : '保存所选模型'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <code
                        style={{
                          padding: '6px 12px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-canvas)',
                          border: '1px dashed var(--border-strong)',
                          fontSize: 16,
                          fontWeight: 700,
                          letterSpacing: '0.12em',
                        }}
                      >
                        {deviceFlow.userCode}
                      </code>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          navigator.clipboard?.writeText(deviceFlow.userCode).catch(() => {})
                          setDeviceCopied(true)
                        }}
                      >
                        {deviceCopied ? <Check size={13} /> : <Copy size={13} />}
                        {deviceCopied ? '已复制' : '复制授权码'}
                      </button>
                      <a
                        href={deviceFlow.verificationUri}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-primary btn-sm"
                      >
                        打开 GitHub 授权 <ExternalLink size={12} />
                      </a>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Loader2 size={12} className="ai-spin" /> 等待你在 GitHub 页面输入授权码并确认…
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="field">
                  <label className="field-label">Base URL</label>
                  <input
                    className="input"
                    value={customBaseUrl}
                    onChange={(e) => setCustomBaseUrl(e.target.value)}
                    placeholder={activeProvider?.api || 'https://api.openai.com/v1'}
                    style={{ height: 34, fontSize: 12.5 }}
                  />
                </div>
                <div className="field">
                  <label className="field-label">
                    API Key
                    {aiStatus?.apiKeyMasked && aiStatus.provider === selectedProviderId && (
                      <span style={{ fontWeight: 400, color: 'var(--ink-muted)', marginLeft: 6 }}>
                        当前：{aiStatus.apiKeyMasked}（留空保持不变）
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    className="input"
                    value={aiApiKey}
                    onChange={(e) => setAiApiKey(e.target.value)}
                    placeholder={
                      activeProvider?.env?.[0] ? `输入 ${activeProvider.env[0]}` : '输入 API Key'
                    }
                    style={{ height: 34, fontSize: 12.5 }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={aiSaving}
                    onClick={handleSaveAi}
                  >
                    {aiSaving ? '保存中…' : '保存模型配置'}
                  </button>
                </div>
              </>
            )}

            {aiMsg && (
              <div
                style={{
                  fontSize: 12,
                  color: aiMsg.type === 'ok' ? 'var(--accent-pine)' : 'var(--color-danger, #a32e22)',
                }}
              >
                {aiMsg.text}
              </div>
            )}

            {aiStatus?.configured && (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: 'var(--color-danger, #a32e22)', height: 28 }}
                  onClick={handleClearAi}
                >
                  <Trash2 size={13} /> 清除当前模型配置
                </button>
              </div>
            )}
          </div>

          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>{t.settingsBackupTitle}</div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="btn btn-secondary btn-sm" onClick={handleExportJson}>
                <Download size={14} /> {t.settingsExportJson}
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => fileRef.current?.click()}
              >
                <Upload size={14} /> {t.settingsRestoreJson}
              </button>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => {
                  onResetDemo()
                  onClose()
                }}
              >
                <RotateCcw size={14} /> {t.settingsResetDemo}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json"
                hidden
                onChange={handleRestoreJson}
              />
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>
            {t.cancel}
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              onSaved()
              onClose()
            }}
          >
            {t.saveSettings}
          </button>
        </div>
      </div>
    </div>
  )
}
