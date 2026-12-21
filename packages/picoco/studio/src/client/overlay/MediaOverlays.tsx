import { useEffect, useRef, useState } from 'react'
import {
  openLightbox,
  openMaskEditor,
  saveLocalToWorkspace,
  sendMediaToChatDraft,
  showToast,
  submitPicccGenerate,
  uploadPicccDataUrl,
  usePicccStore,
} from '../api.ts'
import {
  BrushIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  FolderIcon,
  LayersIcon,
  SparkleIcon,
} from '../icons.tsx'

export function PicccOverlays() {
  const { lightbox, maskTarget, toast } = usePicccStore()

  return (
    <>
      {lightbox && <LightboxModal />}
      {maskTarget && <MaskEditorModal />}
      {toast && <div className="pcc-toast">{toast}</div>}
    </>
  )
}

function LightboxModal() {
  const { lightbox } = usePicccStore()
  const [zoom, setZoom] = useState(1)
  const [bgMode, setBgMode] = useState<'checker' | 'light' | 'dark'>('checker')
  const [comparePos, setComparePos] = useState(50)
  const [hiddenLayers, setHiddenLayers] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!lightbox) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openLightbox(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightbox])

  if (!lightbox) return null

  const isVisual = lightbox.kind === 'image' || lightbox.kind === 'svg'
  const hasSidebar = Boolean(lightbox.layers?.length || lightbox.prompt || lightbox.assetId || lightbox.localId)

  const bgStyle =
    bgMode === 'light'
      ? { background: '#ffffff' }
      : bgMode === 'dark'
        ? { background: '#18181b' }
        : undefined

  return (
    <div className="pcc-overlay-backdrop" onClick={() => openLightbox(null)}>
      <div className="pcc-modal" onClick={e => e.stopPropagation()}>
        <div className="pcc-modal-head">
          <div className="pcc-row" style={{ minWidth: 0 }}>
            <strong style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {lightbox.title || '作品预览'}
            </strong>
            {lightbox.model && (
              <span
                style={{
                  fontSize: 12,
                  color: 'var(--pcc-fg-2)',
                  background: 'var(--pcc-subtle)',
                  padding: '2px 8px',
                  borderRadius: 999,
                }}
              >
                {lightbox.model}
              </span>
            )}
          </div>

          <div className="pcc-row" style={{ flexWrap: 'nowrap' }}>
            {isVisual && (
              <>
                <div className="pcc-seg-track">
                  {([
                    ['checker', '棋盘格'],
                    ['light', '浅底'],
                    ['dark', '深底'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className="pcc-seg-item"
                      style={{ padding: '3px 8px', fontSize: 12 }}
                      data-active={bgMode === id}
                      onClick={() => setBgMode(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="pcc-seg-track pcc-num">
                  <button
                    type="button"
                    className="pcc-seg-item"
                    style={{ padding: '3px 8px', fontSize: 12 }}
                    onClick={() => setZoom(z => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  >
                    -
                  </button>
                  <span style={{ padding: '0 6px', fontSize: 12, color: 'var(--pcc-fg-2)' }}>
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    className="pcc-seg-item"
                    style={{ padding: '3px 8px', fontSize: 12 }}
                    onClick={() => setZoom(z => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  >
                    +
                  </button>
                </div>
              </>
            )}

            <a className="pcc-btn pcc-btn-sm" href={lightbox.url} download>
              <DownloadIcon size={13} /> 下载
            </a>
            {lightbox.localId && (
              <button
                type="button"
                className="pcc-btn pcc-btn-sm"
                onClick={() => {
                  const lid = lightbox.localId
                  if (lid) void saveLocalToWorkspace(lid)
                }}
              >
                <FolderIcon size={13} /> 落盘
              </button>
            )}
            <button type="button" className="pcc-btn pcc-btn-icon pcc-btn-ghost" onClick={() => openLightbox(null)}>
              <CloseIcon size={16} />
            </button>
          </div>
        </div>

        <div className={`pcc-modal-body ${hasSidebar ? 'pcc-lightbox-layout' : ''}`}>
          <div
            className={bgMode === 'checker' && isVisual ? 'pcc-checkerboard' : ''}
            style={{
              ...(lightbox.kind === 'video' ? { background: '#101116' } : isVisual ? bgStyle : { background: 'var(--pcc-subtle)' }),
              borderRadius: 14,
              border: '1px solid var(--pcc-line)',
              minHeight: 400,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'auto',
              position: 'relative',
              padding: 18,
            }}
          >
            {lightbox.kind === 'video' ? (
              <video src={lightbox.url} controls autoPlay style={{ maxWidth: '100%', maxHeight: '70vh', borderRadius: 10 }} />
            ) : lightbox.kind === 'audio' ? (
              <audio src={lightbox.url} controls style={{ width: '100%', maxWidth: 460 }} />
            ) : lightbox.compareUrl ? (
              <div style={{ position: 'relative', maxWidth: '100%', maxHeight: '70vh' }}>
                <img src={lightbox.url} alt="Result" style={{ maxWidth: '100%', maxHeight: '70vh', display: 'block' }} />
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: `${comparePos}%`,
                    overflow: 'hidden',
                    borderRight: '2px solid var(--pcc-accent)',
                  }}
                >
                  <img src={lightbox.compareUrl} alt="Original" style={{ maxHeight: '70vh', display: 'block' }} />
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={comparePos}
                  onChange={e => setComparePos(Number(e.target.value))}
                  style={{ position: 'absolute', bottom: 12, left: '10%', width: '80%' }}
                />
              </div>
            ) : lightbox.layers && lightbox.layers.length > 0 ? (
              <div style={{ position: 'relative', display: 'inline-block' }}>
                {lightbox.layers.map((ly, idx) =>
                  hiddenLayers[ly.asset_id] ? null : (
                    <img
                      key={ly.asset_id}
                      src={ly.url}
                      alt={ly.label || `Layer ${idx + 1}`}
                      style={{
                        position: idx === 0 ? 'relative' : 'absolute',
                        inset: idx === 0 ? undefined : 0,
                        maxWidth: '100%',
                        maxHeight: '68vh',
                        transform: `scale(${zoom})`,
                        transformOrigin: 'center',
                      }}
                    />
                  ),
                )}
              </div>
            ) : (
              <img
                src={lightbox.url}
                alt={lightbox.title || 'Preview'}
                style={{
                  maxWidth: '100%',
                  maxHeight: '70vh',
                  borderRadius: 6,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'center',
                }}
              />
            )}
          </div>

          {hasSidebar && (
            <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {lightbox.layers && lightbox.layers.length > 0 && (
                <div className="pcc-subpanel">
                  <strong style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>图层开关与导出</strong>
                  {lightbox.layers.map((ly, idx) => (
                    <label key={ly.asset_id} className="pcc-row" style={{ justifyContent: 'space-between', marginBottom: 6, cursor: 'pointer' }}>
                      <span style={{ fontSize: 12 }}>{ly.label || `Layer ${idx + 1}`}</span>
                      <input
                        type="checkbox"
                        checked={!hiddenLayers[ly.asset_id]}
                        onChange={e => setHiddenLayers(p => ({ ...p, [ly.asset_id]: !e.target.checked }))}
                      />
                    </label>
                  ))}
                  {lightbox.taskId && (
                    <div className="pcc-row" style={{ marginTop: 10 }}>
                      <a className="pcc-btn pcc-btn-sm" href={`/piccc/api/tasks/${encodeURIComponent(lightbox.taskId)}/export/psd`} download>
                        <LayersIcon size={12} /> 导出 PSD
                      </a>
                      <a className="pcc-btn pcc-btn-sm" href={`/piccc/api/tasks/${encodeURIComponent(lightbox.taskId)}/export/zip`} download>
                        导出 ZIP
                      </a>
                    </div>
                  )}
                </div>
              )}

              {lightbox.prompt && (
                <div className="pcc-subpanel">
                  <div className="pcc-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <strong style={{ fontSize: 12, color: 'var(--pcc-fg-2)' }}>创作提示词</strong>
                    <button
                      type="button"
                      className="pcc-btn pcc-btn-sm pcc-btn-ghost"
                      style={{ height: 24, padding: '0 6px' }}
                      onClick={async () => {
                        await navigator.clipboard?.writeText(lightbox.prompt || '').catch(() => {})
                        showToast('已复制提示词')
                      }}
                    >
                      <CopyIcon size={12} /> 复制
                    </button>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--pcc-fg)', lineHeight: 1.6 }}>{lightbox.prompt}</div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  className="pcc-btn pcc-btn-primary"
                  style={{ width: '100%' }}
                  onClick={() => {
                    sendMediaToChatDraft(`请基于这张皮可作品继续修改（${lightbox.assetId || lightbox.localId}）：`)
                    openLightbox(null)
                  }}
                >
                  <SparkleIcon size={14} /> 发到对话继续改
                </button>
                {lightbox.kind === 'image' && (
                  <button
                    type="button"
                    className="pcc-btn"
                    style={{ width: '100%' }}
                    onClick={() => {
                      openLightbox(null)
                      openMaskEditor({
                        imageUrl: lightbox.url,
                        assetId: lightbox.assetId,
                        localId: lightbox.localId,
                        mode: 'edit',
                      })
                    }}
                  >
                    <BrushIcon size={14} /> 画笔局部重绘
                  </button>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  )
}

function MaskEditorModal() {
  const { maskTarget } = usePicccStore()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const [brushSize, setBrushSize] = useState(28)
  const [toolMode, setToolMode] = useState<'edit' | 'eraser'>(maskTarget?.mode ?? 'edit')
  const [prompt, setPrompt] = useState('')
  const [drawing, setDrawing] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!maskTarget) return
    setToolMode(maskTarget.mode)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openMaskEditor(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [maskTarget])

  if (!maskTarget) return null

  const syncCanvasSize = () => {
    const img = imgRef.current
    const canvas = canvasRef.current
    if (!img || !canvas || !img.naturalWidth) return
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
  }

  const paintAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const rect = canvas.getBoundingClientRect()
    const x = ((clientX - rect.left) / rect.width) * canvas.width
    const y = ((clientY - rect.top) / rect.height) * canvas.height
    const scaleRadius = (brushSize * canvas.width) / Math.max(1, rect.width) / 2

    ctx.fillStyle = 'rgba(0, 124, 230, 0.58)'
    ctx.beginPath()
    ctx.arc(x, y, scaleRadius, 0, Math.PI * 2)
    ctx.fill()
  }

  const exportMaskDataUrl = (): string => {
    const srcCanvas = canvasRef.current
    if (!srcCanvas) throw new Error('画布未就绪')
    const out = document.createElement('canvas')
    out.width = srcCanvas.width
    out.height = srcCanvas.height
    const octx = out.getContext('2d')
    const sctx = srcCanvas.getContext('2d')
    if (!octx || !sctx) throw new Error('画布上下文未就绪')
    octx.fillStyle = '#000000'
    octx.fillRect(0, 0, out.width, out.height)

    const srcData = sctx.getImageData(0, 0, srcCanvas.width, srcCanvas.height)
    const dstData = octx.getImageData(0, 0, out.width, out.height)
    for (let i = 0; i < srcData.data.length; i += 4) {
      if (srcData.data[i + 3] > 10) {
        dstData.data[i] = 255
        dstData.data[i + 1] = 255
        dstData.data[i + 2] = 255
        dstData.data[i + 3] = 255
      }
    }
    octx.putImageData(dstData, 0, 0)
    return out.toDataURL('image/png')
  }

  const handleSubmit = async () => {
    setSubmitting(true)
    try {
      const maskDataUrl = exportMaskDataUrl()
      const uploaded = await uploadPicccDataUrl(maskDataUrl, 'mask.png', 'mask')
      if (toolMode === 'eraser') {
        await submitPicccGenerate({
          category: 'tool',
          toolKind: 'eraser',
          prompt: prompt || '自然消除涂抹区域并补全背景',
          references: [maskTarget.assetId || maskTarget.localId || maskTarget.imageUrl],
          mask: uploaded.fileId,
          wait: true,
        })
        showToast('智能消除完成，可在左侧工作台查看')
      } else {
        await submitPicccGenerate({
          category: 'edit',
          prompt: prompt || '在遮罩区域自然重绘',
          references: [maskTarget.assetId || maskTarget.localId || maskTarget.imageUrl],
          mask: uploaded.fileId,
          wait: true,
        })
        showToast('局部重绘完成，可在左侧工作台查看')
      }
      openMaskEditor(null)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '提交失败')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="pcc-overlay-backdrop" onClick={() => openMaskEditor(null)}>
      <div className="pcc-modal" onClick={e => e.stopPropagation()}>
        <div className="pcc-modal-head">
          <div className="pcc-row" style={{ gap: 12 }}>
            <strong style={{ fontSize: 15 }}>画笔涂抹编辑</strong>
            <div className="pcc-seg-track">
              <button
                type="button"
                className="pcc-seg-item"
                style={{ padding: '4px 10px', fontSize: 12 }}
                data-active={toolMode === 'edit'}
                onClick={() => setToolMode('edit')}
              >
                局部重绘
              </button>
              <button
                type="button"
                className="pcc-seg-item"
                style={{ padding: '4px 10px', fontSize: 12 }}
                data-active={toolMode === 'eraser'}
                onClick={() => setToolMode('eraser')}
              >
                智能消除
              </button>
            </div>
          </div>

          <div className="pcc-row">
            <span style={{ fontSize: 12, color: 'var(--pcc-fg-2)' }}>画笔</span>
            <input
              type="range"
              min={8}
              max={80}
              value={brushSize}
              onChange={e => setBrushSize(Number(e.target.value))}
              style={{ width: 96 }}
            />
            <span className="pcc-num" style={{ fontSize: 12, color: 'var(--pcc-fg-3)', minWidth: 24 }}>
              {brushSize}
            </span>
            <button
              type="button"
              className="pcc-btn pcc-btn-sm pcc-btn-subtle"
              onClick={() => {
                const c = canvasRef.current
                if (c) c.getContext('2d')?.clearRect(0, 0, c.width, c.height)
              }}
            >
              清空涂抹
            </button>
            <button type="button" className="pcc-btn pcc-btn-icon pcc-btn-ghost" onClick={() => openMaskEditor(null)}>
              <CloseIcon size={16} />
            </button>
          </div>
        </div>

        <div className="pcc-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
          <div
            className="pcc-checkerboard"
            style={{
              position: 'relative',
              display: 'inline-block',
              maxWidth: '100%',
              borderRadius: 12,
              overflow: 'hidden',
              border: '1px solid var(--pcc-line)',
            }}
          >
            <img
              ref={imgRef}
              src={maskTarget.imageUrl}
              alt="Mask base"
              onLoad={syncCanvasSize}
              style={{ maxWidth: '100%', maxHeight: '58vh', display: 'block', userSelect: 'none' }}
            />
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                setDrawing(true)
                paintAt(e.clientX, e.clientY)
              }}
              onPointerMove={(e) => {
                if (drawing) paintAt(e.clientX, e.clientY)
              }}
              onPointerUp={() => setDrawing(false)}
              onPointerLeave={() => setDrawing(false)}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                cursor: 'crosshair',
                touchAction: 'none',
              }}
            />
          </div>

          <div className="pcc-row" style={{ width: '100%', maxWidth: 760 }}>
            <input
              className="pcc-input"
              style={{ flex: 1, height: 38 }}
              placeholder={toolMode === 'eraser' ? '可选：说明要擦除的内容（如水印/路人）' : '描述涂抹区域要重绘成什么内容…'}
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
            />
            <button
              type="button"
              className="pcc-btn pcc-btn-primary"
              style={{ height: 38, padding: '0 18px' }}
              disabled={submitting}
              onClick={() => void handleSubmit()}
            >
              <SparkleIcon size={14} />
              <span>{submitting ? '提交中…' : toolMode === 'eraser' ? '执行智能消除' : '执行局部重绘'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
