import { useRef, useState } from 'react'
import { Download, RotateCcw, Upload, X } from 'lucide-react'
import type { AuthConfig, Trip } from '../types/travel'
import { loadGoogleMapsApiKey, saveGoogleMapsApiKey } from '../utils/googleMapsApi'

interface SettingsModalProps {
  open: boolean
  authConfig: AuthConfig
  trips: Trip[]
  onClose: () => void
  onSaveAuthConfig: (cfg: AuthConfig) => void
  onImportBackup: (trips: Trip[]) => void
  onResetDemo: () => void
}

export function SettingsModal({
  open,
  authConfig,
  trips,
  onClose,
  onSaveAuthConfig,
  onImportBackup,
  onResetDemo,
}: SettingsModalProps) {
  const [googleClientId, setGoogleClientId] = useState(authConfig.googleClientId || '')
  const [githubClientId, setGithubClientId] = useState(authConfig.githubClientId || '')
  const [gmapsApiKey, setGmapsApiKey] = useState(() => loadGoogleMapsApiKey())
  const fileRef = useRef<HTMLInputElement>(null)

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
            <h2 className="modal-title">偏好设置与数据备份</h2>
            <p className="modal-sub">配置可选的 OAuth Client ID，或导入导出全部行程 JSON</p>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field">
            <label className="field-label">Google OAuth Client ID（可选）</label>
            <input
              className="input"
              value={googleClientId}
              onChange={(e) => setGoogleClientId(e.target.value)}
              placeholder="xxxxxxxx.apps.googleusercontent.com"
            />
          </div>
          <div className="field">
            <label className="field-label">GitHub OAuth App Client ID（可选）</label>
            <input
              className="input"
              value={githubClientId}
              onChange={(e) => setGithubClientId(e.target.value)}
              placeholder="Ov23li..."
            />
            <span className="field-hint">
              静态 GitHub Pages 环境下默认使用本地隔离会话与 GitHub 公开档案 API。
            </span>
          </div>

          <div className="field">
            <label className="field-label">Google Maps API Key（可选 · Places 实时检索）</label>
            <input
              className="input"
              value={gmapsApiKey}
              onChange={(e) => setGmapsApiKey(e.target.value)}
              placeholder="AIzaSy..."
            />
            <span className="field-hint">
              配置后「发现探索」将优先调用 Google Places API (New) 实时检索美食、景点与好玩推荐；留空则自动使用免 Key 的 OpenStreetMap 实时引擎。
            </span>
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
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>行程数据备份与恢复</div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="btn btn-secondary btn-sm" onClick={handleExportJson}>
                <Download size={14} /> 导出 JSON 备份
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => fileRef.current?.click()}
              >
                <Upload size={14} /> 恢复 JSON 备份
              </button>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => {
                  onResetDemo()
                  onClose()
                }}
              >
                <RotateCcw size={14} /> 重置示例数据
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
            取消
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              saveGoogleMapsApiKey(gmapsApiKey)
              onSaveAuthConfig({
                googleClientId: googleClientId.trim() || undefined,
                githubClientId: githubClientId.trim() || undefined,
              })
              onClose()
            }}
          >
            保存设置
          </button>
        </div>
      </div>
    </div>
  )
}
