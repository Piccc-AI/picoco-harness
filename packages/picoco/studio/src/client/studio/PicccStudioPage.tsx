import { useEffect, useMemo, useRef, useState } from 'react'
import {
  cancelTask,
  deleteCloudAsset,
  deleteTask,
  fetchCloudAssets,
  fetchTasks,
  loadModels,
  logoutPiccc,
  openLightbox,
  openMaskEditor,
  patchCloudAsset,
  quotePiccc,
  refreshPicccState,
  retryTask,
  saveLocalToWorkspace,
  sendMediaToChatDraft,
  setSettingsOpen,
  setStudioTab,
  showToast,
  startBrowserAuth,
  stitchLongImage790,
  submitManualKey,
  submitPicccGenerate,
  toMediaUrl,
  updatePicccConfig,
  uploadPicccDataUrl,
  usePicccStore,
} from '../api.ts'
import {
  ArrowRightIcon,
  AudioIcon,
  BrushIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FolderIcon,
  ImageIcon,
  LogOutIcon,
  PicccBrandMark,
  PlayIcon,
  PlusIcon,
  RatioIcon,
  RefreshIcon,
  SearchIcon,
  SlidersIcon,
  SparkleIcon,
  StarIcon,
  TrashIcon,
  VideoIcon,
  WandIcon,
} from '../icons.tsx'
import type {
  PicccCloudAssetDto,
  PicccImageToolSlug,
  PicccTaskDto,
} from '../../shared/types.ts'
import { SettingsPanel } from './SettingsPanel.tsx'

type StudioMode = 'image' | 'tool' | 'product' | 'video' | 'audio'
type OpenPopover = 'account' | 'model' | 'ratio' | 'resolution' | 'extra' | 'presets' | null

const STARTER_PROMPTS: Array<{ label: string; prompt: string; mode: StudioMode }> = [
  { label: '极简玻璃咖啡杯', prompt: '极简玻璃咖啡杯置于清晨木质桌面，柔和自然光影，商业静物摄影，8K细节', mode: 'image' },
  { label: '护肤精华电商主图', prompt: '高端磨砂玻璃护肤精华瓶，水珠与花瓣环绕，干净纯白浅影棚光，电商高点击主图', mode: 'image' },
  { label: '产品旋转短视频', prompt: '极简无线耳机悬浮慢速360度展示，冷调科技柔光，电影感浅景深', mode: 'video' },
  { label: '温暖品牌开场配音', prompt: '用温柔亲切的中文女声朗读：欢迎来到皮可 AI，让每一次灵感即刻成片。', mode: 'audio' },
]

const PRODUCT_RECIPES: Array<{ label: string; text: string }> = [
  { label: '产品精修', text: '产品精修（保留实物细节、去瑕疵提质感）' },
  { label: '规范白底', text: '规范800×800白底图（居中无杂物）' },
  { label: '高点击主图', text: '1张高点击电商主图（突出核心卖点与氛围）' },
  { label: '详情页分屏', text: '全套详情页分屏并支持790px长图拼接' },
  { label: '全套商品图', text: '1白底 + 4主图 + 5详情页套图（先分析商品再出方案）' },
]

const TOOL_ITEMS: Array<{ slug: PicccImageToolSlug; label: string; hint: string }> = [
  { slug: 'matting', label: '智能抠图', hint: '上传或引用图片，自动识别主体输出透明底 PNG' },
  { slug: 'upscale', label: '高清放大', hint: '无损超分放大 2~4 倍并增强纹理细节' },
  { slug: 'eraser', label: '智能消除', hint: '去除水印、杂物或多余元素并自然补全背景' },
  { slug: 'layers', label: '图层拆解', hint: '智能拆解前景、文字与背景图层，支持导出 PSD / ZIP' },
  { slug: 'svg', label: '可编辑 SVG', hint: '生成或转换语义分层的纯矢量可编辑 SVG' },
]

const WAVE_HEIGHTS = [10, 18, 26, 14, 24, 28, 16, 22, 12, 20, 15]

function AudioStageArt() {
  return (
    <div className="pcc-audio-stage">
      <div className="pcc-audio-orb">
        <AudioIcon size={20} />
      </div>
      <div className="pcc-wave-bars" aria-hidden="true">
        {WAVE_HEIGHTS.map((h, i) => (
          <span key={i} style={{ height: `${h}px` }} />
        ))}
      </div>
    </div>
  )
}

function VideoStageArt({ src }: { src: string }) {
  return (
    <div className="pcc-video-stage">
      <video src={src} muted preload="metadata" />
      <div className="pcc-video-play">
        <PlayIcon size={16} />
      </div>
    </div>
  )
}

function statusLabel(status: string): string {
  switch (status) {
    case 'succeeded':
      return '已完成'
    case 'running':
      return '生成中'
    case 'queued':
      return '排队中'
    case 'failed':
      return '失败'
    case 'cancelled':
      return '已取消'
    default:
      return status
  }
}

export function PicccStudioPage() {
  const store = usePicccStore()
  const { auth, config, models, studioTab, settingsOpen, activeTasks, recentLocalMedia, baseUrl } = store

  // Manual auth fallback
  const [manualOpen, setManualOpen] = useState(false)
  const [manualKey, setManualKey] = useState('')

  // Studio composer state
  const [mode, setMode] = useState<StudioMode>('image')
  const [toolSlug, setToolSlug] = useState<PicccImageToolSlug>('matting')
  const [selectedModel, setSelectedModel] = useState('')
  const [prompt, setPrompt] = useState('')
  const [params, setParams] = useState<Record<string, unknown>>({})
  const [refFileIds, setRefFileIds] = useState<Array<{ id: string; preview: string; name: string }>>([])
  const [quoteCredits, setQuoteCredits] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [studioResults, setStudioResults] = useState<PicccTaskDto[]>([])
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)

  // Library state
  const [libScope, setLibScope] = useState<'cloud' | 'local'>('cloud')
  const [libKind, setLibKind] = useState<string>('all')
  const [libQuery, setLibQuery] = useState('')
  const [favOnly, setFavOnly] = useState(false)
  const [cloudAssets, setCloudAssets] = useState<PicccCloudAssetDto[]>([])
  const [selectedForStitch, setSelectedForStitch] = useState<string[]>([])

  // Tasks state
  const [tasksList, setTasksList] = useState<PicccTaskDto[]>([])

  useEffect(() => {
    void refreshPicccState()
  }, [])

  // Close popovers on outside click or Escape
  useEffect(() => {
    if (!openPopover) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (target && !target.closest('.pcc-popover-wrap')) {
        setOpenPopover(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPopover(null)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [openPopover])

  useEffect(() => {
    if (!settingsOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [settingsOpen])

  // Sync default model & params when mode or config changes
  useEffect(() => {
    setOpenPopover(null)
    if (mode === 'image') {
      setSelectedModel(config.image.model)
      setParams({
        aspect_ratio: config.image.aspect_ratio,
        resolution: config.image.resolution,
        n: config.image.n,
        output_format: config.image.output_format,
        background: config.image.background,
      })
    } else if (mode === 'video') {
      setSelectedModel(config.video.model)
      setParams({
        aspect_ratio: config.video.aspect_ratio,
        resolution: config.video.resolution,
        duration: config.video.duration,
      })
    } else if (mode === 'audio') {
      setSelectedModel(config.audio.model)
      setParams({
        ...(config.audio.voice_id ? { voice_id: config.audio.voice_id } : {}),
        with_subtitles: config.audio.with_subtitles,
      })
    } else if (mode === 'tool') {
      setSelectedModel(config.tools[toolSlug])
      setParams(toolSlug === 'upscale' ? { scale: config.tools.upscale_scale } : {})
    }
  }, [mode, toolSlug, config])

  const currentModelList = useMemo(() => {
    if (mode === 'video') return models.filter(m => m.category === 'video')
    if (mode === 'audio') return models.filter(m => m.category === 'audio')
    if (mode === 'tool') return models.filter(m => m.category === 'tool' || m.category === 'image')
    return models.filter(m => m.category === 'image')
  }, [models, mode])

  const activeContract = useMemo(
    () => models.find(m => m.id === selectedModel),
    [models, selectedModel],
  )

  // Debounced quote
  useEffect(() => {
    if (!auth.authorized || !selectedModel || mode === 'product') {
      setQuoteCredits(null)
      return
    }
    const timer = window.setTimeout(async () => {
      try {
        const q = await quotePiccc({
          model: selectedModel,
          prompt,
          ...params,
          reference_count: refFileIds.length,
        })
        setQuoteCredits(q.estimated_credits)
      } catch {
        setQuoteCredits(null)
      }
    }, 300)
    return () => window.clearTimeout(timer)
  }, [auth.authorized, selectedModel, prompt, params, refFileIds.length, mode])

  const refreshLibrary = async () => {
    if (!auth.authorized) return
    try {
      const res = await fetchCloudAssets({
        kind: libKind,
        q: libQuery,
        favoriteOnly: favOnly,
      })
      setCloudAssets(res.data ?? [])
    } catch {
      // ignore
    }
  }

  const refreshTasksTab = async () => {
    if (!auth.authorized) return
    try {
      setTasksList(await fetchTasks())
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (studioTab === 'library' && libScope === 'cloud') void refreshLibrary()
    if (studioTab === 'tasks') void refreshTasksTab()
  }, [studioTab, libScope, libKind, favOnly, auth.authorized])

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    for (const file of Array.from(files)) {
      const reader = new FileReader()
      reader.onload = async () => {
        try {
          const dataUrl = String(reader.result)
          const up = await uploadPicccDataUrl(dataUrl, file.name)
          setRefFileIds(prev => [...prev, { id: up.fileId, preview: dataUrl, name: file.name }])
        } catch (err) {
          showToast(err instanceof Error ? err.message : '上传参考图失败')
        }
      }
      reader.readAsDataURL(file)
    }
  }

  const handleSubmitStudio = async () => {
    setOpenPopover(null)
    if (mode === 'product') {
      const refs = refFileIds.map(r => r.id).join(' ')
      const text = `请用皮可商品图技能帮我制作商品图：${prompt || '请先分析我的商品信息并给出方案'}${refs ? `\n参考商品图资产：${refs}` : ''}`
      if (sendMediaToChatDraft(text)) {
        showToast('已发送到对话输入框，直接按回车即可启动商品图技能')
      } else {
        await navigator.clipboard?.writeText(text).catch(() => {})
        showToast('已复制商品图指令，请粘贴到对话中发送')
      }
      return
    }

    setSubmitting(true)
    try {
      const payload: Record<string, unknown> = {
        category: mode === 'image' && refFileIds.length > 0 ? 'edit' : mode,
        ...(mode === 'tool' ? { toolKind: toolSlug } : {}),
        model: selectedModel,
        prompt,
        params,
        references: refFileIds.map(r => r.id),
        wait: mode === 'image' || mode === 'tool',
      }
      const res = await submitPicccGenerate(payload)
      setStudioResults(prev => [res.task, ...prev])
      showToast(res.task.status === 'succeeded' ? '生成完成' : '任务已提交，后台实时追踪中')
      void refreshPicccState()
    } catch (err) {
      showToast(err instanceof Error ? err.message : '提交失败')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSaveCurrentAsDefault = async () => {
    if (mode === 'image') {
      await updatePicccConfig({
        image: {
          ...config.image,
          model: selectedModel || config.image.model,
          aspect_ratio: String(params.aspect_ratio ?? config.image.aspect_ratio),
          resolution: String(params.resolution ?? config.image.resolution),
          n: Number(params.n ?? config.image.n),
          output_format: String(params.output_format ?? config.image.output_format),
          background: String(params.background ?? config.image.background),
        },
      })
    } else if (mode === 'video') {
      await updatePicccConfig({
        video: {
          ...config.video,
          model: selectedModel || config.video.model,
          aspect_ratio: String(params.aspect_ratio ?? config.video.aspect_ratio),
          resolution: String(params.resolution ?? config.video.resolution),
          duration: Number(params.duration ?? config.video.duration),
        },
      })
    } else if (mode === 'audio') {
      await updatePicccConfig({
        audio: {
          ...config.audio,
          model: selectedModel || config.audio.model,
          voice_id: String(params.voice_id ?? config.audio.voice_id),
        },
      })
    }
    setOpenPopover(null)
    showToast('已将当前参数设为默认')
  }

  const togglePopover = (key: OpenPopover) => {
    setOpenPopover(cur => (cur === key ? null : key))
  }

  const displayName = auth.account?.profile?.display_name || auth.account?.user_id || '皮可用户'
  const avatarInitial = displayName.slice(0, 1).toUpperCase()
  const freeQuotaSum = auth.account?.free_quotas?.reduce((s, q) => s + q.remaining, 0) ?? 0

  const schemaProps = activeContract?.parameters?.input_schema?.properties
  const ratioOptions = (schemaProps?.aspect_ratio?.enum as string[] | undefined) ?? undefined
  const resolutionOptions = (schemaProps?.resolution?.enum as string[] | undefined) ?? undefined
  const presetsForMode = config.presets.filter(p => p.category === mode)
  const currentToolInfo = TOOL_ITEMS.find(t => t.slug === toolSlug)

  const heroTitle =
    mode === 'product'
      ? '电商商品图 · 一站式出图方案'
      : mode === 'tool'
        ? '专业图像工具箱'
        : mode === 'video'
          ? '描述你想生成的动态画面'
          : mode === 'audio'
            ? '配音、配乐与音效创作'
            : '今天想创作什么？'

  return (
    <div className="pcc-root" ref={rootRef}>
      {/* Slim Single-Row Sticky Header */}
      <header className="pcc-header">
        <div className="pcc-brand">
          <PicccBrandMark size={24} />
          <span>皮可 AI</span>
        </div>

        <div className="pcc-header-center">
          {auth.authorized && (
            <nav className="pcc-seg-track" role="tablist" aria-label="工作台视图">
              <button
                type="button"
                className="pcc-seg-item"
                role="tab"
                aria-selected={studioTab === 'studio'}
                data-active={studioTab === 'studio'}
                onClick={() => setStudioTab('studio')}
              >
                创作
              </button>
              <button
                type="button"
                className="pcc-seg-item"
                role="tab"
                aria-selected={studioTab === 'library'}
                data-active={studioTab === 'library'}
                onClick={() => setStudioTab('library')}
              >
                作品库
              </button>
              <button
                type="button"
                className="pcc-seg-item"
                role="tab"
                aria-selected={studioTab === 'tasks'}
                data-active={studioTab === 'tasks'}
                onClick={() => setStudioTab('tasks')}
              >
                <span>任务队列</span>
                {activeTasks.length > 0 && <span className="pcc-tab-badge pcc-num">{activeTasks.length}</span>}
              </button>
            </nav>
          )}
        </div>

        <div className="pcc-header-right">
          {auth.authorized && auth.account && (
            <div className="pcc-popover-wrap">
              <button
                type="button"
                className="pcc-account-pill"
                onClick={() => togglePopover('account')}
                aria-expanded={openPopover === 'account'}
              >
                <span className="pcc-avatar-dot">{avatarInitial}</span>
                <span className="pcc-num">
                  <strong>{auth.account.available_credits}</strong> 积分
                </span>
                <ChevronDownIcon size={12} />
              </button>

              {openPopover === 'account' && (
                <div className="pcc-popover" data-align="end" style={{ width: 270 }}>
                  <div style={{ padding: '10px 10px 8px' }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{displayName}</div>
                    <div className="pcc-pop-sub">
                      {auth.account.tier?.name || '国内站账号'}
                      {auth.account.reserved_credits > 0 ? ` · 预扣 ${auth.account.reserved_credits} 积分` : ''}
                    </div>
                  </div>
                  <div className="pcc-pop-divider" />
                  <div style={{ padding: '6px 10px', display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ color: 'var(--pcc-fg-2)' }}>可用积分</span>
                    <strong className="pcc-num">{auth.account.available_credits}</strong>
                  </div>
                  {freeQuotaSum > 0 && (
                    <div style={{ padding: '4px 10px 6px', display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ color: 'var(--pcc-fg-2)' }}>今日免费额度</span>
                      <strong className="pcc-num">{freeQuotaSum}</strong>
                    </div>
                  )}
                  <div className="pcc-pop-divider" />
                  <a
                    className="pcc-pop-item"
                    href={`${baseUrl}/pricing`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ textDecoration: 'none' }}
                  >
                    <span>前往 picccai.cn 充值</span>
                    <ExternalLinkIcon size={13} />
                  </a>
                  <button
                    type="button"
                    className="pcc-pop-item"
                    style={{ color: 'var(--pcc-danger)' }}
                    onClick={() => {
                      setOpenPopover(null)
                      void logoutPiccc()
                    }}
                  >
                    <span>退出账号授权</span>
                    <LogOutIcon size={13} />
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="pcc-btn pcc-btn-sm pcc-btn-ghost"
            onClick={() => setSettingsOpen(true)}
            title="默认模型与参数设置"
          >
            <SlidersIcon size={14} />
            <span>默认设置</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="pcc-scroll">
        {!auth.authorized ? (
          <div className="pcc-auth-hero">
            <div className="pcc-auth-head">
              <PicccBrandMark size={44} />
              <h2>连接皮可 AI（picccai.cn）</h2>
              <p>打开浏览器完成登录即可自动完成插件授权，无需二次确认</p>
            </div>

            <div className="pcc-cap-list">
              <div className="pcc-cap-item">
                <span className="pcc-cap-icon"><ImageIcon size={16} /></span>
                <span>多模型生图 / 修图 · 局部重绘与 Batch 套图</span>
              </div>
              <div className="pcc-cap-item">
                <span className="pcc-cap-icon"><WandIcon size={16} /></span>
                <span>智能抠图、超分放大、智能消除、图层拆解、矢量 SVG</span>
              </div>
              <div className="pcc-cap-item">
                <span className="pcc-cap-icon"><SparkleIcon size={16} /></span>
                <span>电商商品图技能（790px 长图拼接）与音视频创作</span>
              </div>
            </div>

            {auth.phase === 'pending' ? (
              <div className="pcc-subpanel" style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>等待浏览器完成登录…</div>
                <div style={{ fontSize: 12, color: 'var(--pcc-fg-2)', marginBottom: 10 }}>
                  授权码：<code style={{ fontWeight: 600 }}>{auth.userCode}</code>
                </div>
                {auth.verificationUri && (
                  <a href={auth.verificationUri} target="_blank" rel="noreferrer" className="pcc-btn pcc-btn-sm">
                    <ExternalLinkIcon size={13} /> 重新打开浏览器授权页
                  </a>
                )}
              </div>
            ) : (
              <button
                type="button"
                className="pcc-btn pcc-btn-primary"
                style={{ width: '100%', height: 40, fontSize: 14 }}
                onClick={() => void startBrowserAuth()}
              >
                <SparkleIcon size={15} />
                <span>一键打开浏览器授权皮可 AI</span>
              </button>
            )}

            {auth.error && (
              <div style={{ color: 'var(--pcc-danger)', fontSize: 12, textAlign: 'center' }}>{auth.error}</div>
            )}

            <div style={{ borderTop: '1px solid var(--pcc-line)', paddingTop: 12, textAlign: 'center' }}>
              <button
                type="button"
                className="pcc-btn pcc-btn-sm pcc-btn-ghost"
                onClick={() => setManualOpen(v => !v)}
              >
                {manualOpen ? '收起手动配置' : '无浏览器环境？手动输入 API Key'}
              </button>
              {manualOpen && (
                <div className="pcc-row" style={{ marginTop: 10 }}>
                  <input
                    type="password"
                    className="pcc-input"
                    style={{ flex: 1 }}
                    placeholder="pcc_live_..."
                    value={manualKey}
                    onChange={e => setManualKey(e.target.value)}
                  />
                  <button
                    type="button"
                    className="pcc-btn pcc-btn-sm"
                    onClick={async () => {
                      try {
                        await submitManualKey(manualKey)
                        showToast('API Key 已保存并验证通过')
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : '验证失败')
                      }
                    }}
                  >
                    保存验证
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : studioTab === 'studio' ? (
          <div className="pcc-container">
            {/* Centered Hero + Composer Dock */}
            <section className="pcc-composer-section">
              <h1 className="pcc-hero-title">{heroTitle}</h1>

              <div className="pcc-seg-track" role="tablist" aria-label="创作模态">
                <button
                  type="button"
                  className="pcc-seg-item"
                  data-active={mode === 'image'}
                  onClick={() => setMode('image')}
                >
                  <ImageIcon size={14} /> 生图 / 修图
                </button>
                <button
                  type="button"
                  className="pcc-seg-item"
                  data-active={mode === 'tool'}
                  onClick={() => setMode('tool')}
                >
                  <WandIcon size={14} /> 图像工具
                </button>
                <button
                  type="button"
                  className="pcc-seg-item"
                  data-active={mode === 'product'}
                  onClick={() => setMode('product')}
                >
                  <SparkleIcon size={14} /> 商品图技能
                </button>
                <button
                  type="button"
                  className="pcc-seg-item"
                  data-active={mode === 'video'}
                  onClick={() => setMode('video')}
                >
                  <VideoIcon size={14} /> 视频
                </button>
                <button
                  type="button"
                  className="pcc-seg-item"
                  data-active={mode === 'audio'}
                  onClick={() => setMode('audio')}
                >
                  <AudioIcon size={14} /> 音频
                </button>
              </div>

              <div className="pcc-composer">
                {/* Mode-specific top strip inside composer */}
                {mode === 'tool' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="pcc-composer-substrip">
                      {TOOL_ITEMS.map(t => (
                        <button
                          key={t.slug}
                          type="button"
                          className="pcc-pill-btn"
                          data-active={toolSlug === t.slug}
                          onClick={() => setToolSlug(t.slug)}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    {currentToolInfo && (
                      <div style={{ fontSize: 12, color: 'var(--pcc-fg-3)', paddingLeft: 2 }}>
                        {currentToolInfo.hint}
                      </div>
                    )}
                  </div>
                )}

                {mode === 'product' && (
                  <div className="pcc-composer-substrip">
                    {PRODUCT_RECIPES.map(r => (
                      <button
                        key={r.label}
                        type="button"
                        className="pcc-pill-btn"
                        onClick={() => setPrompt(prev => (prev.trim() ? `${prev.trim()}，${r.text}` : `请制作${r.text}`))}
                      >
                        + {r.label}
                      </button>
                    ))}
                  </div>
                )}

                {refFileIds.length > 0 && (
                  <div className="pcc-composer-refs">
                    {refFileIds.map(r => (
                      <div key={r.id} className="pcc-ref-thumb">
                        <img src={r.preview} alt={r.name} />
                        <button
                          type="button"
                          className="pcc-ref-remove"
                          title="移除参考图"
                          onClick={() => setRefFileIds(prev => prev.filter(x => x.id !== r.id))}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <textarea
                  className="pcc-composer-textarea"
                  placeholder={
                    mode === 'product'
                      ? '上传商品实拍图或输入商品链接/描述，点击右下角启动电商商品图技能…'
                      : mode === 'tool'
                        ? '可选：补充说明（如消除水印位置、图层拆解要求或 SVG 描述）…'
                        : mode === 'video'
                          ? '描述镜头运动、场景光线、主体动作（可点击左下角 + 上传首尾帧参考图）…'
                          : mode === 'audio'
                            ? '输入旁白文案或描述想要的配乐情绪、节奏、音效…'
                            : '描述你想创作的画面内容、构图与光线（Ctrl/Cmd + Enter 立即生成）…'
                  }
                  value={prompt}
                  onChange={e => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !submitting) {
                      e.preventDefault()
                      void handleSubmitStudio()
                    }
                  }}
                />

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={e => void handleUploadFiles(e.target.files)}
                />

                {/* Bottom Sleek Parameter Bar */}
                <div className="pcc-composer-bar">
                  <div className="pcc-composer-params">
                    <button
                      type="button"
                      className="pcc-btn pcc-btn-icon pcc-btn-subtle"
                      title="添加参考图 / 实拍素材"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <PlusIcon size={15} />
                    </button>

                    {/* Model Popover Chip */}
                    {mode !== 'product' && (
                      <div className="pcc-popover-wrap">
                        <button
                          type="button"
                          className="pcc-param-chip"
                          onClick={() => togglePopover('model')}
                        >
                          <span>{activeContract?.display_name || selectedModel || '选择模型'}</span>
                          <ChevronDownIcon size={12} />
                        </button>
                        {openPopover === 'model' && (
                          <div className="pcc-popover" style={{ width: 300 }}>
                            <div className="pcc-pop-head">
                              <span>选择模型</span>
                              <button
                                type="button"
                                className="pcc-btn pcc-btn-sm pcc-btn-ghost"
                                style={{ height: 24, padding: '0 6px' }}
                                onClick={() => void loadModels(true)}
                                title="刷新模型列表"
                              >
                                <RefreshIcon size={12} />
                              </button>
                            </div>
                            {currentModelList.map(m => (
                              <button
                                key={m.id}
                                type="button"
                                className="pcc-pop-item"
                                data-selected={m.id === selectedModel}
                                onClick={() => {
                                  setSelectedModel(m.id)
                                  setOpenPopover(null)
                                }}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <span>{m.display_name}</span>
                                    {m.badge && (
                                      <span style={{ fontSize: 11, color: 'var(--pcc-accent-text)', background: 'var(--pcc-accent-weak)', padding: '1px 6px', borderRadius: 999 }}>
                                        {m.badge}
                                      </span>
                                    )}
                                  </div>
                                  {m.description && <div className="pcc-pop-sub">{m.description}</div>}
                                </div>
                                {m.id === selectedModel && <CheckIcon size={14} />}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Aspect Ratio Popover Chip */}
                    {mode !== 'product' && ratioOptions && ratioOptions.length > 0 && (
                      <div className="pcc-popover-wrap">
                        <button
                          type="button"
                          className="pcc-param-chip"
                          onClick={() => togglePopover('ratio')}
                        >
                          <RatioIcon size={13} />
                          <span>{String(params.aspect_ratio ?? 'auto')}</span>
                        </button>
                        {openPopover === 'ratio' && (
                          <div className="pcc-popover" style={{ minWidth: 160 }}>
                            <div className="pcc-pop-head">画幅比例</div>
                            {ratioOptions.map(r => (
                              <button
                                key={String(r)}
                                type="button"
                                className="pcc-pop-item"
                                data-selected={String(params.aspect_ratio ?? 'auto') === String(r)}
                                onClick={() => {
                                  setParams(p => ({ ...p, aspect_ratio: String(r) }))
                                  setOpenPopover(null)
                                }}
                              >
                                <span>{String(r)}</span>
                                {String(params.aspect_ratio ?? 'auto') === String(r) && <CheckIcon size={13} />}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Resolution Popover Chip */}
                    {mode !== 'product' && resolutionOptions && resolutionOptions.length > 0 && (
                      <div className="pcc-popover-wrap">
                        <button
                          type="button"
                          className="pcc-param-chip"
                          onClick={() => togglePopover('resolution')}
                        >
                          <span>{String(params.resolution ?? '2K')}</span>
                          <ChevronDownIcon size={12} />
                        </button>
                        {openPopover === 'resolution' && (
                          <div className="pcc-popover" style={{ minWidth: 140 }}>
                            <div className="pcc-pop-head">清晰度</div>
                            {resolutionOptions.map(r => (
                              <button
                                key={String(r)}
                                type="button"
                                className="pcc-pop-item"
                                data-selected={String(params.resolution ?? '2K') === String(r)}
                                onClick={() => {
                                  setParams(p => ({ ...p, resolution: String(r) }))
                                  setOpenPopover(null)
                                }}
                              >
                                <span>{String(r)}</span>
                                {String(params.resolution ?? '2K') === String(r) && <CheckIcon size={13} />}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Extra Count / Duration / Upscale Scale Chip */}
                    {(mode === 'image' || mode === 'video' || (mode === 'tool' && toolSlug === 'upscale')) && (
                      <div className="pcc-popover-wrap">
                        <button
                          type="button"
                          className="pcc-param-chip pcc-num"
                          onClick={() => togglePopover('extra')}
                        >
                          <span>
                            {mode === 'image'
                              ? `${Number(params.n ?? 1)} 张`
                              : mode === 'video'
                                ? `${Number(params.duration ?? 5)}s`
                                : `${Number(params.scale ?? 2)}×`}
                          </span>
                          <ChevronDownIcon size={12} />
                        </button>
                        {openPopover === 'extra' && (
                          <div className="pcc-popover" style={{ minWidth: 130 }}>
                            <div className="pcc-pop-head">
                              {mode === 'image' ? '生成张数' : mode === 'video' ? '视频时长' : '放大倍数'}
                            </div>
                            {(mode === 'image' ? [1, 2, 3, 4] : mode === 'video' ? [4, 5, 8, 10] : [2, 3, 4]).map((val) => {
                              const key = mode === 'image' ? 'n' : mode === 'video' ? 'duration' : 'scale'
                              const cur = Number(params[key] ?? (mode === 'image' ? 1 : mode === 'video' ? 5 : 2))
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  className="pcc-pop-item pcc-num"
                                  data-selected={cur === val}
                                  onClick={() => {
                                    setParams(p => ({ ...p, [key]: val }))
                                    setOpenPopover(null)
                                  }}
                                >
                                  <span>{mode === 'image' ? `${val} 张` : mode === 'video' ? `${val} 秒` : `${val} 倍`}</span>
                                  {cur === val && <CheckIcon size={13} />}
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Presets & Save-as-Default Popover */}
                    {mode !== 'product' && mode !== 'tool' && (
                      <div className="pcc-popover-wrap">
                        <button
                          type="button"
                          className="pcc-param-chip"
                          onClick={() => togglePopover('presets')}
                        >
                          <span>预设</span>
                          <ChevronDownIcon size={12} />
                        </button>
                        {openPopover === 'presets' && (
                          <div className="pcc-popover" style={{ minWidth: 220 }}>
                            {presetsForMode.length > 0 && (
                              <>
                                <div className="pcc-pop-head">快捷场景预设</div>
                                {presetsForMode.map(p => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    className="pcc-pop-item"
                                    onClick={() => {
                                      if (p.model) setSelectedModel(p.model)
                                      setParams(prev => ({ ...prev, ...p.params }))
                                      setOpenPopover(null)
                                      showToast(`已应用预设「${p.name}」`)
                                    }}
                                  >
                                    <span>{p.name}</span>
                                  </button>
                                ))}
                                <div className="pcc-pop-divider" />
                              </>
                            )}
                            <button
                              type="button"
                              className="pcc-pop-item"
                              style={{ color: 'var(--pcc-accent-text)', fontWeight: 500 }}
                              onClick={() => void handleSaveCurrentAsDefault()}
                            >
                              <span>保存当前参数为默认</span>
                              <CheckIcon size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="pcc-composer-actions">
                    {quoteCredits !== null && (
                      <span className="pcc-cost-text">预计 {quoteCredits} 积分</span>
                    )}
                    <button
                      type="button"
                      className="pcc-btn pcc-btn-primary"
                      disabled={submitting}
                      onClick={() => void handleSubmitStudio()}
                    >
                      <SparkleIcon size={14} />
                      <span>{submitting ? '处理中…' : mode === 'product' ? '启动商品图技能' : '立即生成'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Recent Creations Visual-First Gallery */}
            <section>
              <div className="pcc-section-head">
                <div className="pcc-section-title">
                  <span>最近创作</span>
                  {recentLocalMedia.length > 0 && (
                    <span className="pcc-section-count pcc-num">({recentLocalMedia.length})</span>
                  )}
                </div>
                <button
                  type="button"
                  className="pcc-btn pcc-btn-sm pcc-btn-ghost"
                  onClick={() => setStudioTab('library')}
                >
                  <span>查看全部作品</span>
                  <ArrowRightIcon size={13} />
                </button>
              </div>

              {studioResults.length === 0 && recentLocalMedia.length === 0 ? (
                <div className="pcc-empty-stage">
                  <h3>画布已就绪</h3>
                  <p>在上方输入创意即可出图，或在对话中直接让皮可生图、修图、做全套电商商品图。也可以点下面示例快速体验：</p>
                  <div className="pcc-row" style={{ justifyContent: 'center', marginTop: 4 }}>
                    {STARTER_PROMPTS.map(sp => (
                      <button
                        key={sp.label}
                        type="button"
                        className="pcc-btn pcc-btn-sm pcc-btn-subtle"
                        onClick={() => {
                          setMode(sp.mode)
                          setPrompt(sp.prompt)
                        }}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="pcc-gallery-grid">
                  {recentLocalMedia.slice(0, 24).map((item) => {
                    const url = toMediaUrl(item.proxyUrl || item.remoteUrl)
                    return (
                      <article key={item.id} className="pcc-art-card">
                        <div
                          className="pcc-art-frame"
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
                          {item.kind !== 'image' && (
                            <span className="pcc-art-kind-badge">
                              {item.kind === 'video' ? '视频' : item.kind === 'audio' ? '音频' : 'SVG'}
                            </span>
                          )}

                          {item.kind === 'video' ? (
                            <VideoStageArt src={url} />
                          ) : item.kind === 'audio' ? (
                            <AudioStageArt />
                          ) : (
                            <img src={url} alt={item.title || 'Piccc'} />
                          )}

                          <div className="pcc-art-dock" onClick={e => e.stopPropagation()}>
                            <button
                              type="button"
                              className="pcc-dock-btn"
                              onClick={() => sendMediaToChatDraft(`请基于这张皮可图片继续修改（${item.assetId || item.id}）：`)}
                            >
                              发到对话
                            </button>
                            {item.kind === 'image' && (
                              <button
                                type="button"
                                className="pcc-dock-btn"
                                onClick={() =>
                                  openMaskEditor({
                                    imageUrl: url,
                                    assetId: item.assetId,
                                    localId: item.id,
                                    mode: 'edit',
                                  })
                                }
                              >
                                <BrushIcon size={12} /> 重绘
                              </button>
                            )}
                            <button
                              type="button"
                              className="pcc-dock-btn pcc-dock-icon"
                              title="保存到当前工作区"
                              onClick={() => void saveLocalToWorkspace(item.id)}
                            >
                              <FolderIcon size={13} />
                            </button>
                          </div>
                        </div>

                        <div className="pcc-art-meta">
                          <div className="pcc-art-title" title={item.title || item.prompt}>
                            {item.title || item.modelCode || '皮可作品'}
                          </div>
                          <div className="pcc-art-sub">{item.modelCode || item.kind}</div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        ) : studioTab === 'library' ? (
          <div className="pcc-container">
            <div className="pcc-library-bar">
              <div className="pcc-filter-group">
                <div className="pcc-seg-track">
                  <button
                    type="button"
                    className="pcc-seg-item"
                    data-active={libScope === 'cloud'}
                    onClick={() => setLibScope('cloud')}
                  >
                    云端作品库
                  </button>
                  <button
                    type="button"
                    className="pcc-seg-item"
                    data-active={libScope === 'local'}
                    onClick={() => setLibScope('local')}
                  >
                    本地缓存
                  </button>
                </div>

                {(['all', 'image', 'video', 'audio'] as const).map(k => (
                  <button
                    key={k}
                    type="button"
                    className="pcc-pill-btn"
                    data-active={libKind === k}
                    onClick={() => setLibKind(k)}
                  >
                    {k === 'all' ? '全部' : k === 'image' ? '图片' : k === 'video' ? '视频' : '音频'}
                  </button>
                ))}

                <button
                  type="button"
                  className="pcc-pill-btn"
                  data-active={favOnly}
                  onClick={() => setFavOnly(v => !v)}
                >
                  <StarIcon size={12} filled={favOnly} /> 仅收藏
                </button>
              </div>

              <div className="pcc-row">
                <div className="pcc-search-wrap">
                  <span className="pcc-search-icon">
                    <SearchIcon size={14} />
                  </span>
                  <input
                    className="pcc-search-input"
                    placeholder="搜索作品名称…"
                    value={libQuery}
                    onChange={e => setLibQuery(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && void refreshLibrary()}
                  />
                </div>
                <button type="button" className="pcc-btn pcc-btn-sm" onClick={() => void refreshLibrary()}>
                  搜索
                </button>
              </div>
            </div>

            <div className="pcc-gallery-grid">
              {libScope === 'cloud'
                ? cloudAssets.map((a) => {
                  const checked = selectedForStitch.includes(a.id)
                  const thumb = toMediaUrl(a.thumb_url || a.url)
                  const url = toMediaUrl(a.url)
                  const mediaKind = a.media_kind || (a as { kind?: string }).kind || 'image'
                  return (
                    <article key={a.id} className="pcc-art-card">
                      <div
                        className="pcc-art-frame"
                        onClick={() =>
                          openLightbox({
                            title: a.title || a.id,
                            url,
                            kind: (mediaKind as 'image' | 'video' | 'audio' | 'svg') || 'image',
                            assetId: a.id,
                          })
                        }
                      >
                        {mediaKind !== 'image' && (
                          <span className="pcc-art-kind-badge">
                            {mediaKind === 'video' ? '视频' : mediaKind === 'audio' ? '音频' : 'SVG'}
                          </span>
                        )}

                        <div
                          className="pcc-art-top-actions"
                          data-visible={checked || a.is_favorite ? 'true' : undefined}
                          onClick={e => e.stopPropagation()}
                        >
                          {mediaKind === 'image' && (
                            <button
                              type="button"
                              className="pcc-art-overlay-btn"
                              data-active={checked}
                              title={checked ? '取消拼接选择' : '选择用于 790px 拼长图'}
                              onClick={() =>
                                setSelectedForStitch(prev =>
                                  prev.includes(a.id) ? prev.filter(x => x !== a.id) : [...prev, a.id],
                                )
                              }
                            >
                              <CheckIcon size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="pcc-art-overlay-btn"
                            data-active={a.is_favorite}
                            title={a.is_favorite ? '取消收藏' : '收藏'}
                            onClick={async () => {
                              await patchCloudAsset(a.id, { is_favorite: !a.is_favorite })
                              void refreshLibrary()
                            }}
                          >
                            <StarIcon size={13} filled={a.is_favorite} />
                          </button>
                        </div>

                        {mediaKind === 'video' ? (
                          <VideoStageArt src={url} />
                        ) : mediaKind === 'audio' ? (
                          <AudioStageArt />
                        ) : (
                          <img src={thumb} alt={a.title || a.id} />
                        )}

                        <div className="pcc-art-dock" onClick={e => e.stopPropagation()}>
                          <button
                            type="button"
                            className="pcc-dock-btn"
                            onClick={() => sendMediaToChatDraft(`请使用皮可资产 ${a.id} 进行处理：`)}
                          >
                            进对话
                          </button>
                          {mediaKind === 'image' && (
                            <button
                              type="button"
                              className="pcc-dock-btn"
                              onClick={() => openMaskEditor({ imageUrl: url, assetId: a.id, mode: 'edit' })}
                            >
                              重绘
                            </button>
                          )}
                          <button
                            type="button"
                            className="pcc-dock-btn pcc-dock-icon"
                            title="删除作品"
                            onClick={async () => {
                              await deleteCloudAsset(a.id)
                              void refreshLibrary()
                              showToast('已删除作品')
                            }}
                          >
                            <TrashIcon size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="pcc-art-meta">
                        <div className="pcc-art-title" title={a.title || a.id}>
                          {a.title || a.id}
                        </div>
                        <div className="pcc-art-sub">
                          {mediaKind === 'video' ? '视频作品' : mediaKind === 'audio' ? '音频作品' : a.width && a.height ? `${a.width}×${a.height}` : '图片作品'}
                        </div>
                      </div>
                    </article>
                  )
                })
                : recentLocalMedia
                  .filter(m => libKind === 'all' || m.kind === libKind)
                  .filter(m => !libQuery.trim() || (m.title || m.modelCode || m.id).toLowerCase().includes(libQuery.trim().toLowerCase()))
                  .map((m) => {
                    const url = toMediaUrl(m.proxyUrl)
                    return (
                      <article key={m.id} className="pcc-art-card">
                        <div
                          className="pcc-art-frame"
                          onClick={() =>
                            openLightbox({
                              title: m.title || m.id,
                              url,
                              kind: m.kind,
                              taskId: m.taskId,
                              assetId: m.assetId,
                              localId: m.id,
                              prompt: m.prompt,
                              model: m.modelCode,
                            })
                          }
                        >
                          {m.kind !== 'image' && (
                            <span className="pcc-art-kind-badge">
                              {m.kind === 'video' ? '视频' : m.kind === 'audio' ? '音频' : 'SVG'}
                            </span>
                          )}
                          {m.kind === 'video' ? (
                            <VideoStageArt src={url} />
                          ) : m.kind === 'audio' ? (
                            <AudioStageArt />
                          ) : (
                            <img src={url} alt={m.title || m.id} />
                          )}

                          <div className="pcc-art-dock" onClick={e => e.stopPropagation()}>
                            <button
                              type="button"
                              className="pcc-dock-btn"
                              onClick={() => void saveLocalToWorkspace(m.id)}
                            >
                              <FolderIcon size={12} /> 落盘
                            </button>
                            <a className="pcc-dock-btn pcc-dock-icon" href={url} download title="下载">
                              <DownloadIcon size={13} />
                            </a>
                          </div>
                        </div>

                        <div className="pcc-art-meta">
                          <div className="pcc-art-title">{m.title || m.id}</div>
                          <div className="pcc-art-sub">{m.modelCode || '本地缓存'}</div>
                        </div>
                      </article>
                    )
                  })}
            </div>

            {selectedForStitch.length > 0 && (
              <div className="pcc-float-dock">
                <span className="pcc-num">已选择 {selectedForStitch.length} 张详情图</span>
                <button
                  type="button"
                  className="pcc-btn pcc-btn-sm pcc-btn-ghost"
                  onClick={() => setSelectedForStitch([])}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="pcc-btn pcc-btn-sm pcc-btn-primary"
                  style={{ borderRadius: 999 }}
                  onClick={async () => {
                    await stitchLongImage790(selectedForStitch)
                    setSelectedForStitch([])
                  }}
                >
                  拼接 790px 长图
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="pcc-tasks-wrap">
            <div className="pcc-section-head">
              <div className="pcc-section-title">
                <span>任务队列</span>
                {tasksList.length > 0 && <span className="pcc-section-count pcc-num">({tasksList.length})</span>}
              </div>
              <button type="button" className="pcc-btn pcc-btn-sm" onClick={() => void refreshTasksTab()}>
                <RefreshIcon size={13} /> 刷新
              </button>
            </div>

            {tasksList.length === 0 ? (
              <div className="pcc-empty-stage">
                <h3>暂无历史任务</h3>
                <p>在创作工坊或对话中发起生图、工具处理或音视频任务后，进度与历史记录会展示在这里。</p>
              </div>
            ) : (
              <div className="pcc-task-list">
                {tasksList.map((t) => {
                  const live = store.taskUpdates[t.id] ?? t
                  return (
                    <div key={t.id} className="pcc-task-row">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="pcc-row" style={{ gap: 10 }}>
                          <span className="pcc-status-badge" data-status={live.status}>
                            <span className="pcc-status-dot" />
                            <span>
                              {statusLabel(live.status)}
                              {live.status === 'running' && live.progress > 0 ? ` ${live.progress}%` : ''}
                            </span>
                          </span>
                          <strong style={{ fontSize: 13 }}>{live.model}</strong>
                          <span className="pcc-num" style={{ fontSize: 12, color: 'var(--pcc-fg-3)' }}>
                            {live.id}
                          </span>
                        </div>
                        {live.prompt && (
                          <div
                            style={{
                              fontSize: 13,
                              color: 'var(--pcc-fg-2)',
                              marginTop: 6,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {live.prompt}
                          </div>
                        )}
                        {(live.status === 'queued' || live.status === 'running') && (
                          <div className="pcc-progress-bar" style={{ marginTop: 8 }}>
                            <div className="pcc-progress-fill" style={{ width: `${Math.max(8, live.progress)}%` }} />
                          </div>
                        )}
                      </div>

                      <div className="pcc-row" style={{ flexShrink: 0 }}>
                        {(live.status === 'queued' || live.status === 'running') && (
                          <button type="button" className="pcc-btn pcc-btn-sm" onClick={() => void cancelTask(live.id)}>
                            取消
                          </button>
                        )}
                        {(live.status === 'failed' || live.status === 'cancelled') && (
                          <button
                            type="button"
                            className="pcc-btn pcc-btn-sm"
                            onClick={async () => {
                              await retryTask(live.id)
                              void refreshTasksTab()
                            }}
                          >
                            重试
                          </button>
                        )}
                        {(live.status === 'succeeded' || live.status === 'failed' || live.status === 'cancelled') && (
                          <button
                            type="button"
                            className="pcc-btn pcc-btn-sm pcc-btn-ghost pcc-btn-danger"
                            onClick={async () => {
                              await deleteTask(live.id)
                              void refreshTasksTab()
                            }}
                          >
                            <TrashIcon size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Default Settings Modal */}
      {settingsOpen && (
        <div className="pcc-overlay-backdrop" onClick={() => setSettingsOpen(false)}>
          <div className="pcc-modal pcc-modal-sm" onClick={e => e.stopPropagation()}>
            <div className="pcc-modal-head">
              <div className="pcc-row">
                <SlidersIcon size={15} />
                <strong style={{ fontSize: 15 }}>默认模型与参数配置</strong>
              </div>
              <button type="button" className="pcc-btn pcc-btn-icon pcc-btn-ghost" onClick={() => setSettingsOpen(false)}>
                <CloseIcon size={16} />
              </button>
            </div>
            <div className="pcc-modal-body">
              <SettingsPanel compact />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
