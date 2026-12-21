import {
  cancelTask,
  openLightbox,
  openMaskEditor,
  openPicccStudio,
  saveLocalToWorkspace,
  sendMediaToChatDraft,
  showToast,
  startBrowserAuth,
  stitchLongImage790,
  submitPicccGenerate,
  toMediaUrl,
  usePicccStore,
} from '../api.ts'
import {
  BrushIcon,
  FolderIcon,
  LayersIcon,
  PicccBrandMark,
  SparkleIcon,
} from '../icons.tsx'
import type { LocalMediaEntry, PicccTaskDto } from '../../shared/types.ts'

interface ToolCardOwner {
  callId?: string
  toolName?: string
  phase?: string
  block?: {
    name?: string
    arguments?: unknown
    call?: { name?: string; arguments?: unknown }
    content?: Array<{ type?: string; text?: string }>
  }
}

interface ParsedToolResult {
  needsAuth?: boolean
  error?: string
  message?: string
  batch?: boolean
  task?: PicccTaskDto
  tasks?: Array<{
    localFiles?: Array<{ id: string }>
    task?: { output?: { images?: Array<{ asset_id: string }> } }
  }>
  localFiles?: LocalMediaEntry[]
  warnings?: string[]
  [key: string]: unknown
}

function parseToolResultJson(owner: ToolCardOwner): ParsedToolResult | null {
  const blocks = owner.block?.content
  if (!Array.isArray(blocks)) return null
  for (const b of blocks) {
    if (b?.type === 'text' && typeof b.text === 'string') {
      try {
        return JSON.parse(b.text)
      } catch {
        // ignore non-JSON text
      }
    }
  }
  return null
}

function ToolTaskSection({
  task,
  localFiles,
  title,
}: {
  task: PicccTaskDto
  localFiles?: LocalMediaEntry[]
  title?: string
}) {
  const store = usePicccStore()
  const live = store.taskUpdates[task.id] ?? task
  const files = localFiles && localFiles.length > 0 ? localFiles : live.local_files ?? []
  const out = live.output
  const isRunning = live.status === 'queued' || live.status === 'running'

  const mediaUrlFor = (assetId?: string, remoteUrl?: string) => {
    const loc = files.find(f => (assetId && f.assetId === assetId) || (remoteUrl && f.remoteUrl === remoteUrl))
    return toMediaUrl(loc?.proxyUrl || remoteUrl)
  }

  const renderDockActions = (url: string, assetId?: string, localId?: string) => (
    <div className="pcc-art-dock" onClick={e => e.stopPropagation()}>
      <button
        type="button"
        className="pcc-dock-btn"
        onClick={() => sendMediaToChatDraft(`请继续修改这张皮可图片（${assetId || localId}）：`)}
      >
        继续改
      </button>
      <button
        type="button"
        className="pcc-dock-btn"
        onClick={() => openMaskEditor({ imageUrl: url, assetId, localId, mode: 'edit' })}
      >
        <BrushIcon size={11} /> 重绘
      </button>
      <button
        type="button"
        className="pcc-dock-btn"
        onClick={async () => {
          showToast('正在抠图…')
          await submitPicccGenerate({ category: 'tool', toolKind: 'matting', references: [assetId || localId || url], wait: true })
          showToast('抠图完成，可在左侧工作台查看')
        }}
      >
        抠图
      </button>
      <button
        type="button"
        className="pcc-dock-btn"
        onClick={async () => {
          showToast('正在高清放大…')
          await submitPicccGenerate({ category: 'tool', toolKind: 'upscale', references: [assetId || localId || url], wait: true })
          showToast('高清放大完成')
        }}
      >
        放大
      </button>
      {localId && (
        <button
          type="button"
          className="pcc-dock-btn pcc-dock-icon"
          title="保存到工作区"
          onClick={() => void saveLocalToWorkspace(localId)}
        >
          <FolderIcon size={12} />
        </button>
      )}
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {title && <div style={{ fontSize: 12, fontWeight: 600 }}>{title}</div>}

      {isRunning && (
        <div>
          <div className="pcc-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 12, color: 'var(--pcc-fg-2)' }}>
              {live.model} · 生成中 {live.progress > 0 ? `${live.progress}%` : '…'}
            </span>
            <button type="button" className="pcc-btn pcc-btn-sm pcc-btn-subtle" onClick={() => void cancelTask(live.id)}>
              取消
            </button>
          </div>
          <div className="pcc-progress-bar">
            <div className="pcc-progress-fill" style={{ width: `${Math.max(10, live.progress)}%` }} />
          </div>
        </div>
      )}

      {live.status === 'failed' && (
        <div style={{ color: 'var(--pcc-danger)', fontSize: 12 }}>
          生成失败：{live.error?.message || '服务异常'}
        </div>
      )}

      {/* Images */}
      {out?.kind === 'image' && (out.images?.length ?? 0) > 0 && (
        <div className="pcc-tool-images">
          {(out.images ?? []).map((im, i) => {
            const loc = files.find(f => f.assetId === im.asset_id || f.remoteUrl === im.url)
            const url = mediaUrlFor(im.asset_id, im.url)
            return (
              <div
                key={im.asset_id || i}
                className="pcc-art-frame pcc-art-card"
                onClick={() =>
                  openLightbox({
                    title: live.model,
                    url,
                    kind: 'image',
                    taskId: live.id,
                    assetId: im.asset_id,
                    localId: loc?.id,
                    prompt: live.prompt,
                    model: live.model,
                  })
                }
              >
                <img src={url} alt={live.prompt || 'Piccc Image'} />
                {renderDockActions(url, im.asset_id, loc?.id)}
              </div>
            )
          })}
        </div>
      )}

      {/* Layered Image */}
      {out?.kind === 'layered_image' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="pcc-tool-images">
            {(out.layers ?? []).map((ly, i) => {
              const url = mediaUrlFor(ly.asset_id, ly.url)
              return (
                <div
                  key={ly.asset_id || i}
                  className="pcc-art-frame pcc-checkerboard"
                  onClick={() =>
                    openLightbox({
                      title: `${live.model} · 多图层预览`,
                      url,
                      kind: 'image',
                      taskId: live.id,
                      assetId: ly.asset_id,
                      layers: out.layers?.map(x => ({
                        asset_id: x.asset_id,
                        url: mediaUrlFor(x.asset_id, x.url),
                        label: x.label || undefined,
                      })),
                    })
                  }
                >
                  <img src={url} alt={ly.label || `Layer ${i + 1}`} />
                </div>
              )
            })}
          </div>
          <div className="pcc-row">
            <a className="pcc-btn pcc-btn-sm pcc-btn-subtle" href={`/piccc/api/tasks/${encodeURIComponent(live.id)}/export/psd`} download>
              <LayersIcon size={12} /> 导出 PSD
            </a>
            <a className="pcc-btn pcc-btn-sm pcc-btn-subtle" href={`/piccc/api/tasks/${encodeURIComponent(live.id)}/export/zip`} download>
              导出分层 ZIP
            </a>
          </div>
        </div>
      )}

      {/* SVG */}
      {out?.kind === 'svg' && (out.svgs?.length ?? 0) > 0 && (
        <div className="pcc-tool-images">
          {(out.svgs ?? []).map((s, i) => {
            const url = mediaUrlFor(s.asset_id, s.url)
            return (
              <div
                key={s.asset_id || i}
                className="pcc-art-frame pcc-art-card pcc-checkerboard"
                onClick={() => openLightbox({ title: '可编辑分层 SVG', url, kind: 'svg', taskId: live.id, assetId: s.asset_id })}
              >
                <img src={url} alt="SVG" />
                <div className="pcc-art-dock" onClick={e => e.stopPropagation()}>
                  <a className="pcc-dock-btn" href={url} download={`${s.asset_id || 'vector'}.svg`}>下载 .svg</a>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Tool Output */}
      {out?.kind === 'tool' && (out.items?.length ?? 0) > 0 && (
        <div className="pcc-tool-images">
          {(out.items ?? []).map((it, i) => {
            const loc = files.find(f => f.assetId === it.asset_id || f.remoteUrl === it.url)
            const url = mediaUrlFor(it.asset_id, it.url)
            return (
              <div
                key={it.asset_id || i}
                className="pcc-art-frame pcc-art-card pcc-checkerboard"
                onClick={() => openLightbox({ title: live.model, url, kind: 'image', taskId: live.id, assetId: it.asset_id, localId: loc?.id })}
              >
                <img src={url} alt={it.label || 'Tool result'} />
                {renderDockActions(url, it.asset_id, loc?.id)}
              </div>
            )
          })}
        </div>
      )}

      {/* Video */}
      {out?.kind === 'video' && (out.videos?.length ?? 0) > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(out.videos ?? []).map((v, i) => {
            const url = mediaUrlFor(v.asset_id, v.url)
            return (
              <video
                key={v.asset_id || i}
                src={url}
                poster={v.cover_url ? toMediaUrl(v.cover_url) : undefined}
                controls
                style={{ width: '100%', maxWidth: 460, borderRadius: 12, background: '#101116' }}
              />
            )
          })}
        </div>
      )}

      {/* Audio */}
      {out?.kind === 'audio' && (out.audios?.length ?? 0) > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {(out.audios ?? []).map((a, i) => (
            <audio key={a.asset_id || i} src={mediaUrlFor(a.asset_id, a.url)} controls style={{ width: '100%', maxWidth: 420 }} />
          ))}
        </div>
      )}
    </div>
  )
}

export function PicccToolCard(owner: ToolCardOwner) {
  const store = usePicccStore()
  const toolName = owner.toolName || owner.block?.name || owner.block?.call?.name || 'piccc'
  const parsed = owner.phase === 'result' ? parseToolResultJson(owner) : null

  return (
    <div className="pcc-tool-card">
      <div className="pcc-tool-head">
        <div className="pcc-row">
          <PicccBrandMark size={18} />
          <strong style={{ fontSize: 13 }}>皮可 AI · {toolName.replace(/^piccc_/, '')}</strong>
        </div>
        <button type="button" className="pcc-btn pcc-btn-sm pcc-btn-ghost" onClick={() => openPicccStudio()}>
          打开工作台
        </button>
      </div>

      {owner.phase !== 'result' && (
        <div>
          <div style={{ fontSize: 12, color: 'var(--pcc-fg-2)', marginBottom: 6 }}>
            正在执行皮可 AI 任务…
            {store.activeTasks[0] ? ` (${store.activeTasks[0].model} ${store.activeTasks[0].progress}%)` : ''}
          </div>
          <div className="pcc-progress-bar">
            <div className="pcc-progress-fill" style={{ width: `${Math.max(18, store.activeTasks[0]?.progress ?? 20)}%` }} />
          </div>
        </div>
      )}

      {parsed?.needsAuth && (
        <div className="pcc-subpanel">
          <div style={{ fontSize: 13, marginBottom: 10 }}>{parsed.message}</div>
          <button type="button" className="pcc-btn pcc-btn-primary pcc-btn-sm" onClick={() => void startBrowserAuth()}>
            <SparkleIcon size={13} /> 一键打开浏览器授权皮可 AI
          </button>
        </div>
      )}

      {parsed?.batch && Array.isArray(parsed.tasks) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {parsed.tasks.map((item: { title?: string; task: PicccTaskDto; localFiles?: LocalMediaEntry[] }, idx: number) => (
            <ToolTaskSection key={item.task?.id || idx} task={item.task} localFiles={item.localFiles} title={item.title} />
          ))}
          {parsed.tasks.length > 1 && (
            <div className="pcc-row">
              <button
                type="button"
                className="pcc-btn pcc-btn-sm pcc-btn-primary"
                onClick={() => {
                  const ids = (parsed.tasks ?? [])
                    .flatMap(it => (
                      it.localFiles?.map(f => f.id)
                      ?? it.task?.output?.images?.map(im => im.asset_id)
                      ?? []
                    ))
                    .filter(Boolean)
                  void stitchLongImage790(ids)
                }}
              >
                一键导出 790px 详情长图
              </button>
            </div>
          )}
        </div>
      )}

      {parsed?.task && (
        <ToolTaskSection task={parsed.task} localFiles={parsed.localFiles} />
      )}

      {parsed && !parsed.needsAuth && !parsed.batch && !parsed.task && (
        <div style={{ fontSize: 12, color: 'var(--pcc-fg-2)', maxHeight: 160, overflow: 'auto' }}>
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>
            {JSON.stringify(parsed, null, 2)}
          </pre>
        </div>
      )}
    </div>
  )
}
