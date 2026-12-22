import { useEffect, useRef, useState } from 'react'
import { Camera, ChevronLeft, ChevronRight, Trash2, Upload, X } from 'lucide-react'
import type { TravelPhoto, Trip } from '../types/travel'
import { addDays } from '../utils/format'
import { compressImageFile } from '../utils/photoDb'

interface PhotosViewProps {
  trip: Trip
  photos: TravelPhoto[]
  onUploadPhoto: (photo: TravelPhoto) => Promise<void>
  onDeletePhoto: (photoId: string) => Promise<void>
}

export function PhotosView({
  trip,
  photos,
  onUploadPhoto,
  onDeletePhoto,
}: PhotosViewProps) {
  const [filterDay, setFilterDay] = useState<number | 'all'>('all')
  const [uploadDay, setUploadDay] = useState(0)
  const [uploadCaption, setUploadCaption] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const tripPhotos = photos
    .filter((p) => p.tripId === trip.id)
    .filter((p) => (filterDay === 'all' ? true : p.dayIndex === filterDay))

  useEffect(() => {
    if (lightboxIdx === null) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setLightboxIdx(null)
      if (e.key === 'ArrowRight') {
        setLightboxIdx((i) => (i === null ? null : (i + 1) % tripPhotos.length))
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((i) =>
          i === null ? null : (i - 1 + tripPhotos.length) % tripPhotos.length,
        )
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightboxIdx, tripPhotos.length])

  async function processFiles(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (!list.length) return
    setUploading(true)
    try {
      for (const file of list) {
        const { dataUrl, thumbUrl, width, height } = await compressImageFile(file)
        const baseName = file.name.replace(/\.[^.]+$/, '')
        await onUploadPhoto({
          id: `ph-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          tripId: trip.id,
          dayIndex: uploadDay,
          caption: uploadCaption.trim() || baseName,
          mood: '旅途记录',
          takenAt: addDays(trip.startDate, uploadDay),
          url: dataUrl,
          thumbUrl,
          width,
          height,
          isBuiltIn: false,
        })
      }
      setUploadCaption('')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="view-enter">
      <div
        className={`upload-dropzone ${dragActive ? 'drag-active' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragActive(true)
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragActive(false)
          if (e.dataTransfer.files) processFiles(e.dataTransfer.files)
        }}
      >
        <div className="upload-info">
          <div className="upload-icon-circle">
            <Upload size={22} />
          </div>
          <div>
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 18 }}>
              上传旅途照片到「{trip.title}」
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--ink-muted)' }}>
              拖拽图片至此或点击选择，自动压缩并安全保存在浏览器 IndexedDB 中
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <select
            className="select"
            style={{ width: 140 }}
            value={uploadDay}
            onChange={(e) => setUploadDay(Number(e.target.value))}
            aria-label="关联日程"
          >
            {Array.from({ length: trip.days }).map((_, d) => (
              <option key={d} value={d}>
                Day {d + 1} · {addDays(trip.startDate, d)}
              </option>
            ))}
          </select>
          <input
            className="input"
            style={{ width: 200 }}
            value={uploadCaption}
            onChange={(e) => setUploadCaption(e.target.value)}
            placeholder="为照片写一句注脚（可选）"
          />
          <button
            id="btn-upload-photos"
            className="btn btn-primary"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            <Camera size={15} /> {uploading ? '处理中…' : '选择照片'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) processFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </div>
      </div>

      <div className="photo-filter-bar">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            className={`btn btn-sm ${filterDay === 'all' ? 'btn-ink' : 'btn-secondary'}`}
            onClick={() => setFilterDay('all')}
          >
            全部 ({photos.filter((p) => p.tripId === trip.id).length})
          </button>
          {Array.from({ length: trip.days }).map((_, d) => {
            const count = photos.filter((p) => p.tripId === trip.id && p.dayIndex === d).length
            return (
              <button
                key={d}
                className={`btn btn-sm ${filterDay === d ? 'btn-ink' : 'btn-secondary'}`}
                onClick={() => setFilterDay(d)}
              >
                Day {d + 1} ({count})
              </button>
            )
          })}
        </div>
        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
          点击任意照片可全屏预览 · 支持键盘 ← / → 切换
        </span>
      </div>

      {tripPhotos.length === 0 ? (
        <div className="empty-state">
          <Camera size={28} style={{ color: 'var(--ink-muted)' }} />
          <div style={{ fontWeight: 600 }}>这一天还没有上传照片</div>
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            上传的照片会自动收录进「旅行集锦」杂志页面与导出海报中。
          </div>
        </div>
      ) : (
        <div className="photo-masonry">
          {tripPhotos.map((photo, idx) => (
            <figure key={photo.id} className="photo-card" style={{ margin: 0 }}>
              <div className="photo-frame" onClick={() => setLightboxIdx(idx)}>
                <img
                  src={photo.thumbUrl || photo.url}
                  alt={photo.caption}
                  loading="lazy"
                />
              </div>
              <figcaption className="photo-meta">
                <div className="photo-caption">{photo.caption}</div>
                <div className="photo-sub">
                  <span>
                    Day {photo.dayIndex + 1} · {photo.takenAt}
                  </span>
                  {!photo.isBuiltIn ? (
                    <button
                      className="icon-btn"
                      style={{ width: 26, height: 26, color: '#a32e22' }}
                      onClick={() => onDeletePhoto(photo.id)}
                      title="删除照片"
                    >
                      <Trash2 size={13} />
                    </button>
                  ) : (
                    <span className="badge status-planned" style={{ fontSize: 10.5 }}>
                      示例影像
                    </span>
                  )}
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {lightboxIdx !== null && tripPhotos[lightboxIdx] && (
        <div className="lightbox-backdrop" onClick={() => setLightboxIdx(null)}>
          <button
            className="icon-btn"
            style={{
              position: 'fixed',
              top: 18,
              right: 20,
              color: '#fff',
              background: 'rgba(255,255,255,0.12)',
            }}
            onClick={() => setLightboxIdx(null)}
            aria-label="关闭预览"
          >
            <X size={20} />
          </button>

          {tripPhotos.length > 1 && (
            <>
              <button
                className="lightbox-nav prev"
                onClick={(e) => {
                  e.stopPropagation()
                  setLightboxIdx((lightboxIdx - 1 + tripPhotos.length) % tripPhotos.length)
                }}
                aria-label="上一张"
              >
                <ChevronLeft size={22} />
              </button>
              <button
                className="lightbox-nav next"
                onClick={(e) => {
                  e.stopPropagation()
                  setLightboxIdx((lightboxIdx + 1) % tripPhotos.length)
                }}
                aria-label="下一张"
              >
                <ChevronRight size={22} />
              </button>
            </>
          )}

          <img
            className="lightbox-img"
            src={tripPhotos[lightboxIdx].url}
            alt={tripPhotos[lightboxIdx].caption}
            onClick={(e) => e.stopPropagation()}
          />
          <div className="lightbox-caption-bar" onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 15, fontWeight: 500 }}>
              {tripPhotos[lightboxIdx].caption}
            </div>
            <div style={{ fontSize: 12, opacity: 0.72, marginTop: 4 }}>
              Day {tripPhotos[lightboxIdx].dayIndex + 1} · {tripPhotos[lightboxIdx].takenAt} ·{' '}
              {lightboxIdx + 1} / {tripPhotos.length}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
