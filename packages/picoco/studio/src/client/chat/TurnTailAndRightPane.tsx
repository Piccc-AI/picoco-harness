import {
  openLightbox,
  openMaskEditor,
  openPicccStudio,
  saveLocalToWorkspace,
  sendMediaToChatDraft,
  toMediaUrl,
  usePicccStore,
} from '../api.ts'
import {
  AudioIcon,
  BrushIcon,
  FolderIcon,
  ImageIcon,
  PicccBrandMark,
  PlayIcon,
} from '../icons.tsx'

export function TurnTailPicccStrip({ sessionId }: { sessionId?: string }) {
  const { recentLocalMedia } = usePicccStore()
  const items = recentLocalMedia
    .filter(m => !sessionId || !m.sessionId || m.sessionId === sessionId)
    .slice(0, 6)

  if (items.length === 0) return null

  return (
    <div className="pcc-row" style={{ marginTop: 6 }}>
      {items.map(item => (
        <button
          key={item.id}
          type="button"
          className="pcc-pill-btn"
          style={{ border: '1px solid var(--pcc-line)', background: 'var(--pcc-surface)', color: 'var(--pcc-fg)' }}
          onClick={() =>
            openLightbox({
              title: item.title || item.modelCode,
              url: toMediaUrl(item.proxyUrl || item.remoteUrl),
              kind: item.kind,
              taskId: item.taskId,
              assetId: item.assetId,
              localId: item.id,
              prompt: item.prompt,
              model: item.modelCode,
            })
          }
        >
          <ImageIcon size={12} />
          <span>{item.title?.slice(0, 14) || item.modelCode || '皮可作品'}</span>
        </button>
      ))}
    </div>
  )
}

export function RightMediaPane() {
  const { recentLocalMedia } = usePicccStore()

  return (
    <div className="pcc-root" style={{ padding: 14, overflow: 'auto' }}>
      <div className="pcc-row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="pcc-row">
          <PicccBrandMark size={18} />
          <strong style={{ fontSize: 13 }}>本会话皮可媒体</strong>
        </div>
        <button type="button" className="pcc-btn pcc-btn-sm pcc-btn-subtle" onClick={() => openPicccStudio('library')}>
          全部作品库
        </button>
      </div>

      {recentLocalMedia.length === 0 ? (
        <div className="pcc-subpanel" style={{ color: 'var(--pcc-fg-3)', textAlign: 'center', padding: 24 }}>
          暂无生成媒体，可在对话中让皮可生成图片、视频或音频。
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {recentLocalMedia.slice(0, 20).map((item) => {
            const url = toMediaUrl(item.proxyUrl || item.remoteUrl)
            return (
              <article key={item.id} className="pcc-art-card">
                <div
                  className="pcc-art-frame"
                  style={{ aspectRatio: '16 / 10' }}
                  onClick={() =>
                    openLightbox({
                      title: item.title || item.modelCode,
                      url,
                      kind: item.kind,
                      taskId: item.taskId,
                      assetId: item.assetId,
                      localId: item.id,
                      prompt: item.prompt,
                      model: item.modelCode,
                    })
                  }
                >
                  {item.kind === 'video' ? (
                    <div className="pcc-video-stage">
                      <video src={url} muted preload="metadata" />
                      <div className="pcc-video-play"><PlayIcon size={14} /></div>
                    </div>
                  ) : item.kind === 'audio' ? (
                    <div className="pcc-audio-stage">
                      <div className="pcc-audio-orb"><AudioIcon size={18} /></div>
                    </div>
                  ) : (
                    <img src={url} alt={item.title || item.id} />
                  )}

                  <div className="pcc-art-dock" onClick={e => e.stopPropagation()}>
                    <button
                      type="button"
                      className="pcc-dock-btn"
                      onClick={() => sendMediaToChatDraft(`请基于这张皮可媒体继续修改（${item.assetId || item.id}）：`)}
                    >
                      发到对话
                    </button>
                    {item.kind === 'image' && (
                      <button
                        type="button"
                        className="pcc-dock-btn"
                        onClick={() => openMaskEditor({ imageUrl: url, assetId: item.assetId, localId: item.id, mode: 'edit' })}
                      >
                        <BrushIcon size={11} /> 重绘
                      </button>
                    )}
                    <button
                      type="button"
                      className="pcc-dock-btn pcc-dock-icon"
                      title="保存到工作区"
                      onClick={() => void saveLocalToWorkspace(item.id)}
                    >
                      <FolderIcon size={12} />
                    </button>
                  </div>
                </div>

                <div className="pcc-art-meta">
                  <div className="pcc-art-title">{item.title || item.modelCode}</div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
