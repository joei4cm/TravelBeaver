import { useRef, useState } from 'react'
import { Download, RotateCcw, Upload, X } from 'lucide-react'
import type { Trip } from '../types/travel'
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
  const fileRef = useRef<HTMLInputElement>(null)
  const t = MESSAGES[lang]

  if (!open) return null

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
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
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
              padding: 16,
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
