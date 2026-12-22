import { useEffect, useState } from 'react'
import { Check, Copy, Lock, Share2, ShieldCheck, Users, X } from 'lucide-react'
import type { Trip, UserProfile } from '../types/travel'
import {
  createShareLink,
  fetchTripMembers,
  isCloudEnabled,
  upsertCloudTrip,
  type TripMember,
} from '../utils/cloudApi'

interface ShareModalProps {
  open: boolean
  trip: Trip
  user: UserProfile | null
  onClose: () => void
  onOpenAuth: () => void
  onNotify: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void
}

const ROLE_LABEL: Record<string, string> = {
  owner: '创建者',
  editor: '可编辑协作者',
  viewer: '仅查看',
}

export function ShareModal({
  open,
  trip,
  user,
  onClose,
  onOpenAuth,
  onNotify,
}: ShareModalProps) {
  const [linkRole, setLinkRole] = useState<'viewer' | 'editor'>('editor')
  const [shareUrl, setShareUrl] = useState('')
  const [members, setMembers] = useState<TripMember[]>([])
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  const cloudReady = Boolean(user?.mode === 'oauth' && isCloudEnabled())

  useEffect(() => {
    if (!open || !cloudReady) return
    fetchTripMembers(trip.id).then(setMembers)
  }, [open, trip.id, cloudReady])

  if (!open) return null

  async function handleGenerateLink() {
    setLoading(true)
    try {
      // Ensure latest trip is synced encrypted to D1 first
      await upsertCloudTrip(trip)
      const res = await createShareLink(trip.id, linkRole)
      if (res?.shareUrl) {
        setShareUrl(res.shareUrl)
        onNotify(
          `已生成「${linkRole === 'editor' ? '可协作编辑' : '仅查看'}」加密分享链接`,
          'success',
        )
      } else {
        onNotify('云端尚未就绪（请确认 D1/R2 Worker 部署完成）', 'warning')
      }
    } finally {
      setLoading(false)
    }
  }

  async function handleCopy() {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      onNotify('已复制协作链接到剪贴板', 'success')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      onNotify('复制失败，请手动选中复制', 'error')
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="upload-icon-circle" style={{ width: 38, height: 38 }}>
              <Share2 size={18} />
            </div>
            <div>
              <h2 className="modal-title">分享与多人协作</h2>
              <p className="modal-sub">「{trip.title}」· AES-256-GCM 加密云存储</p>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* Encryption notice */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 9,
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--accent-pine-soft)',
              color: '#22473a',
              fontSize: 12,
              lineHeight: 1.5,
            }}
          >
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              所有行程数据与云端照片在写入 <strong>Cloudflare D1 / R2</strong> 前均自动通过{' '}
              <strong>AES-256-GCM</strong> 独立随机 IV 加密存储。
            </div>
          </div>

          {!cloudReady ? (
            <div className="empty-state" style={{ padding: '24px 18px' }}>
              <Lock size={24} style={{ color: 'var(--accent-terracotta)' }} />
              <div style={{ fontWeight: 600 }}>登录后开启云端协作与加密同步</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', maxWidth: 340 }}>
                使用 Google 或 GitHub 官方 OAuth 登录后，即可生成协作链接、邀请好友共同编辑行程与共享照片。
              </div>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onClose()
                  onOpenAuth()
                }}
              >
                去登录开启协作
              </button>
            </div>
          ) : (
            <>
              <div className="field">
                <label className="field-label">协作链接权限</label>
                <div className="import-tabs">
                  <button
                    className={`import-tab ${linkRole === 'editor' ? 'active' : ''}`}
                    onClick={() => {
                      setLinkRole('editor')
                      setShareUrl('')
                    }}
                  >
                    可编辑协作（共同规划 / 传照片）
                  </button>
                  <button
                    className={`import-tab ${linkRole === 'viewer' ? 'active' : ''}`}
                    onClick={() => {
                      setLinkRole('viewer')
                      setShareUrl('')
                    }}
                  >
                    仅查看（只读分享）
                  </button>
                </div>
              </div>

              <button
                className="btn btn-primary"
                onClick={handleGenerateLink}
                disabled={loading}
              >
                <Share2 size={14} /> {loading ? '正在同步并生成链接…' : '生成加密协作链接'}
              </button>

              {shareUrl && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="input" readOnly value={shareUrl} style={{ fontSize: 12 }} />
                  <button className="btn btn-secondary btn-sm" style={{ height: 38 }} onClick={handleCopy}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? '已复制' : '复制'}
                  </button>
                </div>
              )}

              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: 'var(--ink-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    marginBottom: 8,
                  }}
                >
                  <Users size={14} /> 当前协作者 ({members.length || 1})
                </div>
                {members.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    当前只有你（创建者）。生成链接后发送给好友，对方登录后打开即可自动加入。
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {members.map((m) => (
                      <div key={m.user_id} className="preview-place-row">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                          {m.user_avatar ? (
                            <img src={m.user_avatar} alt={m.user_name} className="user-avatar" />
                          ) : (
                            <span className="user-avatar">
                              {(m.user_name || '旅').slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>{m.user_name}</div>
                            <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{m.user_email}</div>
                          </div>
                        </div>
                        <span className={`badge ${m.role === 'owner' ? 'cat-sight' : m.role === 'editor' ? 'status-done' : 'status-planned'}`}>
                          {ROLE_LABEL[m.role] || m.role}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
