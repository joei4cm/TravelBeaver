import { useEffect, useRef, useState } from 'react'
import { Download, RotateCcw, ShieldCheck, Sparkles, Trash2, Upload, X } from 'lucide-react'
import type { Trip } from '../types/travel'
import {
  AI_PROVIDER_PRESETS,
  deleteAiConfig,
  fetchAiConfigStatus,
  saveAiConfig,
  type AiConfigState,
  type AiProviderId,
} from '../utils/aiPlanner'
import { loadGoogleMapsApiKey, saveGoogleMapsApiKey } from '../utils/googleMapsApi'
import { LANG_LABELS, MESSAGES, type AppLang } from '../utils/i18n'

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
  const [gmapsApiKey, setGmapsApiKey] = useState(() => loadGoogleMapsApiKey())
  const [aiStatus, setAiStatus] = useState<AiConfigState | null>(null)
  const [aiProvider, setAiProvider] = useState<AiProviderId>('deepseek')
  const [aiBaseUrl, setAiBaseUrl] = useState(AI_PROVIDER_PRESETS[0].baseUrl)
  const [aiModel, setAiModel] = useState(AI_PROVIDER_PRESETS[0].defaultModel)
  const [aiApiKey, setAiApiKey] = useState('')
  const [aiSaving, setAiSaving] = useState(false)
  const [aiMsg, setAiMsg] = useState<{ text: string; type: 'ok' | 'err' } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const t = MESSAGES[lang]

  useEffect(() => {
    if (!open) return
    setAiMsg(null)
    fetchAiConfigStatus().then((st) => {
      setAiStatus(st)
      if (st.configured) {
        setAiProvider(st.provider)
        setAiBaseUrl(st.baseUrl)
        setAiModel(st.model)
        setAiApiKey('')
      }
    })
  }, [open])

  if (!open) return null

  function selectPreset(id: AiProviderId) {
    setAiProvider(id)
    const preset = AI_PROVIDER_PRESETS.find((p) => p.id === id)
    if (preset && id !== 'custom') {
      setAiBaseUrl(preset.baseUrl)
      setAiModel(preset.defaultModel)
    }
  }

  async function handleSaveAi() {
    setAiSaving(true)
    setAiMsg(null)
    try {
      const next = await saveAiConfig({
        provider: aiProvider,
        baseUrl: aiBaseUrl.trim(),
        model: aiModel.trim(),
        apiKey: aiApiKey.trim(),
      })
      setAiStatus(next)
      setAiApiKey('')
      setAiMsg({
        text:
          next.storageMode === 'cloud'
            ? '已通过 AES-256-GCM 加密保存至云端，请求经 Worker 代理转发'
            : '已保存至本地，请求将经 Cloudflare Worker 代理转发（无跨域）',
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
    await deleteAiConfig()
    setAiStatus({
      configured: false,
      provider: 'deepseek',
      baseUrl: AI_PROVIDER_PRESETS[0].baseUrl,
      model: AI_PROVIDER_PRESETS[0].defaultModel,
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

  const activePreset = AI_PROVIDER_PRESETS.find((p) => p.id === aiProvider)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card wide" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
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

          {/* AI Model Proxy Configuration */}
          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-default)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5 }}>
                <Sparkles size={15} style={{ color: 'var(--accent-terracotta)' }} />
                AI 模型配置（经 Worker 代理）
              </div>
              {aiStatus?.configured && (
                <span className="badge status-done" style={{ fontSize: 10.5, gap: 4 }}>
                  <ShieldCheck size={11} />
                  {aiStatus.storageMode === 'cloud' ? '云端加密已保存' : '本地已配置'}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {AI_PROVIDER_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`btn btn-sm ${aiProvider === p.id ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                  onClick={() => selectPreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {activePreset?.hint && (
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{activePreset.hint}</div>
            )}

            <div className="form-grid-2">
              <div className="field">
                <label className="field-label">Base URL</label>
                <input
                  className="input"
                  value={aiBaseUrl}
                  onChange={(e) => setAiBaseUrl(e.target.value)}
                  placeholder="https://api.deepseek.com"
                  style={{ height: 34, fontSize: 12.5 }}
                />
              </div>
              <div className="field">
                <label className="field-label">模型名称</label>
                <input
                  className="input"
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  placeholder="deepseek-chat"
                  style={{ height: 34, fontSize: 12.5 }}
                />
              </div>
            </div>

            <div className="field">
              <label className="field-label">
                API Key
                {aiStatus?.apiKeyMasked && (
                  <span style={{ fontWeight: 400, color: 'var(--ink-muted)', marginLeft: 6 }}>
                    当前：{aiStatus.apiKeyMasked}（留空则保持不变）
                  </span>
                )}
              </label>
              <input
                type="password"
                className="input"
                value={aiApiKey}
                onChange={(e) => setAiApiKey(e.target.value)}
                placeholder={aiStatus?.hasApiKey ? '如需更换请输入新的 API Key' : 'sk-...'}
                style={{ height: 34, fontSize: 12.5 }}
              />
            </div>

            {aiMsg && (
              <div
                style={{
                  fontSize: 12,
                  color: aiMsg.type === 'ok' ? 'var(--accent-pine)' : '#a32e22',
                }}
              >
                {aiMsg.text}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={aiSaving}
                onClick={handleSaveAi}
              >
                {aiSaving ? '保存中…' : '保存模型配置'}
              </button>
              {aiStatus?.configured && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: '#a32e22' }}
                  onClick={handleClearAi}
                >
                  <Trash2 size={13} /> 清除
                </button>
              )}
            </div>
          </div>

          <div className="field">
            <label className="field-label">{t.settingsGmapsKey}</label>
            <input
              className="input"
              value={gmapsApiKey}
              onChange={(e) => setGmapsApiKey(e.target.value)}
              placeholder="AIzaSy..."
            />
            <span className="field-hint">{t.settingsGmapsHint}</span>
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
              saveGoogleMapsApiKey(gmapsApiKey)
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
