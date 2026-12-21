import { useCallback, useState, type ReactNode } from 'react'
import {
  resetPicccConfig,
  showToast,
  updatePicccConfig,
  usePicccStore,
} from '../api.ts'
import {
  AudioIcon,
  BrushIcon,
  HardDriveIcon,
  ImageIcon,
  RefreshIcon,
  SparkleIcon,
  VideoIcon,
  WandIcon,
} from '../icons.tsx'
import type { PicccModelContract, PicccPluginConfig } from '../../shared/types.ts'

type SettingsGroup = 'image' | 'edit' | 'product' | 'tools' | 'video' | 'audio' | 'storage'

function SettingRow({
  title,
  desc,
  children,
}: {
  title: string
  desc?: string
  children: ReactNode
}) {
  return (
    <div className="pcc-setting-row">
      <div className="pcc-setting-info">
        <div className="pcc-setting-title">{title}</div>
        {desc && <div className="pcc-setting-desc">{desc}</div>}
      </div>
      <div className="pcc-setting-ctrl">{children}</div>
    </div>
  )
}

function ToggleSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean
  label: string
  onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="pcc-switch"
      data-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span className="pcc-switch-knob" />
    </button>
  )
}

function SchemaBooleanRow({
  propKey,
  description,
  checked,
  onChange,
}: {
  propKey: string
  description?: string
  checked: boolean
  onChange: (key: string, value: unknown) => void
}) {
  const handleToggle = useCallback((next: boolean) => {
    onChange(propKey, next)
  }, [onChange, propKey])
  return (
    <SettingRow title={propKey} desc={description}>
      <ToggleSwitch checked={checked} label={propKey} onChange={handleToggle} />
    </SettingRow>
  )
}

function renderSchemaOverrideRows(
  model: PicccModelContract | undefined,
  currentOverrides: Record<string, unknown>,
  onChange: (key: string, value: unknown) => void,
) {
  const props = model?.parameters?.input_schema?.properties
  if (!props) return null
  const skip = new Set([
    'prompt',
    'model',
    'aspect_ratio',
    'resolution',
    'n',
    'output_format',
    'background',
    'duration',
    'web_search',
    'image_search',
  ])
  const extraEntries = Object.entries(props).filter(([k]) => !skip.has(k))
  if (extraEntries.length === 0) return null

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--pcc-fg-2)', marginBottom: 4 }}>
        {model.display_name} 专属参数覆盖
      </div>
      {extraEntries.map(([key, prop]) => {
        const val = currentOverrides[key] ?? prop.default ?? ''
        if (Array.isArray(prop.enum) && prop.enum.length > 0) {
          return (
            <SettingRow key={key} title={key} desc={prop.description}>
              <select
                className="pcc-select"
                value={String(val)}
                onChange={e => onChange(key, e.target.value)}
              >
                <option value="">跟随模型默认</option>
                {prop.enum.map(opt => (
                  <option key={String(opt)} value={String(opt)}>
                    {String(opt)}
                  </option>
                ))}
              </select>
            </SettingRow>
          )
        }
        if (prop.type === 'boolean') {
          return (
            <SchemaBooleanRow
              key={key}
              propKey={key}
              description={prop.description}
              checked={Boolean(val)}
              onChange={onChange}
            />
          )
        }
        return (
          <SettingRow key={key} title={key} desc={prop.description}>
            <input
              className="pcc-input"
              value={String(val)}
              onChange={e =>
                onChange(key, prop.type === 'integer' ? Number(e.target.value) : e.target.value)
              }
            />
          </SettingRow>
        )
      })}
    </div>
  )
}

export function SettingsPanel({ compact = false }: { compact?: boolean }) {
  const { config, models } = usePicccStore()
  const [group, setGroup] = useState<SettingsGroup>('image')
  const [saving, setSaving] = useState(false)

  const imageModels = models.filter(m => m.category === 'image')
  const videoModels = models.filter(m => m.category === 'video')
  const audioModels = models.filter(m => m.category === 'audio')

  const savePatch = useCallback(async (patch: Partial<PicccPluginConfig>) => {
    setSaving(true)
    try {
      await updatePicccConfig(patch)
      showToast('默认配置已保存')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }, [])

  const handleToggleWebSearch = useCallback((next: boolean) => {
    void savePatch({ image: { ...config.image, web_search: next } })
  }, [config.image, savePatch])

  const handleToggleImageSearch = useCallback((next: boolean) => {
    void savePatch({ image: { ...config.image, image_search: next } })
  }, [config.image, savePatch])

  const updateOverride = (modelCode: string, key: string, value: unknown) => {
    const prev = config.modelOverrides[modelCode] ?? {}
    const nextModel = Object.fromEntries(Object.entries(prev).filter(([k]) => k !== key))
    if (value !== '' && value !== undefined) nextModel[key] = value
    void savePatch({
      modelOverrides: {
        ...config.modelOverrides,
        [modelCode]: nextModel,
      },
    })
  }

  const groups: Array<{ id: SettingsGroup; label: string; icon: ReactNode }> = [
    { id: 'image', label: '文生图', icon: <ImageIcon size={14} /> },
    { id: 'edit', label: '修图编辑', icon: <BrushIcon size={14} /> },
    { id: 'product', label: '商品图技能', icon: <SparkleIcon size={14} /> },
    { id: 'tools', label: '5大图像工具', icon: <WandIcon size={14} /> },
    { id: 'video', label: '视频生成', icon: <VideoIcon size={14} /> },
    { id: 'audio', label: '音频生成', icon: <AudioIcon size={14} /> },
    { id: 'storage', label: '保存与风控', icon: <HardDriveIcon size={14} /> },
  ]

  const activeGroupLabel = groups.find(g => g.id === group)?.label ?? ''
  const activeImageModel = imageModels.find(m => m.id === config.image.model)
  const activeVideoModel = videoModels.find(m => m.id === config.video.model)

  return (
    <div className={compact ? '' : 'pcc-auth-hero'} style={compact ? undefined : { maxWidth: 860, margin: '0 auto', padding: 20 }}>
      <div className="pcc-settings-shell">
        <nav className="pcc-settings-nav" aria-label="设置分类">
          {groups.map(g => (
            <button
              key={g.id}
              type="button"
              className="pcc-settings-nav-item"
              data-active={group === g.id}
              onClick={() => setGroup(g.id)}
            >
              {g.icon}
              <span>{g.label}</span>
            </button>
          ))}
        </nav>

        <div className="pcc-settings-pane">
          <div className="pcc-settings-pane-head">
            <div>
              <strong style={{ fontSize: 15 }}>{activeGroupLabel}</strong>
              <span style={{ marginLeft: 10, fontSize: 12, color: 'var(--pcc-fg-3)' }}>
                更改自动保存，仅作用于后续未显式指定参数的调用
              </span>
            </div>
            <button
              type="button"
              className="pcc-btn pcc-btn-sm pcc-btn-subtle"
              disabled={saving}
              onClick={async () => {
                await resetPicccConfig()
                showToast('已恢复推荐默认配置')
              }}
            >
              <RefreshIcon size={12} /> 恢复推荐默认
            </button>
          </div>

          {group === 'image' && (
            <div>
              <SettingRow title="默认生图模型" desc="对话生图及创作工坊未指定模型时使用">
                <select
                  className="pcc-select"
                  value={config.image.model}
                  onChange={e => void savePatch({ image: { ...config.image, model: e.target.value } })}
                >
                  {imageModels.length === 0 && (
                    <>
                      <option value="nano-banana-3-ext">Nano Banana 3 Ext（推荐默认）</option>
                      <option value="seedream-5-5">Seedream 5.5</option>
                      <option value="gpt-image-2.6-ext">GPT Image 2.6 Ext</option>
                      <option value="gemini-nano-banana-3">Nano Banana 3</option>
                    </>
                  )}
                  {imageModels.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.display_name} ({m.id})
                    </option>
                  ))}
                </select>
              </SettingRow>

              <SettingRow title="默认画幅比例">
                <select
                  className="pcc-select"
                  value={config.image.aspect_ratio}
                  onChange={e => void savePatch({ image: { ...config.image, aspect_ratio: e.target.value } })}
                >
                  {['auto', '1:1', '3:4', '4:3', '16:9', '9:16', '2:3', '3:2', '21:9'].map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </SettingRow>

              <SettingRow title="默认清晰度" desc="若所选模型不支持某档位，插件会自动就近适配">
                <div className="pcc-seg-track">
                  {['1K', '2K', '4K', '8K'].map(r => (
                    <button
                      key={r}
                      type="button"
                      className="pcc-seg-item"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      data-active={config.image.resolution === r}
                      onClick={() => void savePatch({ image: { ...config.image, resolution: r } })}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </SettingRow>

              <SettingRow title="单次默认生成张数 / 输出格式">
                <div className="pcc-row" style={{ flexWrap: 'nowrap' }}>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    className="pcc-input pcc-num"
                    style={{ width: 64 }}
                    value={config.image.n}
                    onChange={e => void savePatch({ image: { ...config.image, n: Number(e.target.value) || 1 } })}
                  />
                  <select
                    className="pcc-select"
                    style={{ width: 110 }}
                    value={config.image.output_format}
                    onChange={e => void savePatch({ image: { ...config.image, output_format: e.target.value } })}
                  >
                    <option value="png">PNG</option>
                    <option value="jpeg">JPEG</option>
                    <option value="webp">WebP</option>
                  </select>
                </div>
              </SettingRow>

              <SettingRow title="默认背景模式">
                <div className="pcc-seg-track">
                  {([
                    ['auto', '自动'],
                    ['transparent', '透明底'],
                    ['opaque', '实底'],
                  ] as const).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className="pcc-seg-item"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      data-active={config.image.background === val}
                      onClick={() => void savePatch({ image: { ...config.image, background: val } })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </SettingRow>

              <SettingRow title="联网检索增强" desc="开启后生图参考实时网页知识">
                <ToggleSwitch
                  checked={config.image.web_search}
                  label="联网搜索"
                  onChange={handleToggleWebSearch}
                />
              </SettingRow>

              <SettingRow title="图搜视觉参考" desc="开启后辅助检索相似参考构图">
                <ToggleSwitch
                  checked={config.image.image_search}
                  label="图搜参考"
                  onChange={handleToggleImageSearch}
                />
              </SettingRow>

              {renderSchemaOverrideRows(
                activeImageModel,
                config.modelOverrides[config.image.model] ?? {},
                (k, v) => updateOverride(config.image.model, k, v),
              )}
            </div>
          )}

          {group === 'edit' && (
            <div>
              <SettingRow title="默认修图 / 参考编辑模型">
                <select
                  className="pcc-select"
                  value={config.edit.model}
                  onChange={e => void savePatch({ edit: { ...config.edit, model: e.target.value } })}
                >
                  <option value="inherit">跟随文生图默认模型</option>
                  {imageModels.map(m => (
                    <option key={m.id} value={m.id}>{m.display_name} ({m.id})</option>
                  ))}
                </select>
              </SettingRow>

              <SettingRow title="默认修图清晰度">
                <div className="pcc-seg-track">
                  {['1K', '2K', '4K', '8K'].map(r => (
                    <button
                      key={r}
                      type="button"
                      className="pcc-seg-item"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      data-active={config.edit.resolution === r}
                      onClick={() => void savePatch({ edit: { ...config.edit, resolution: r } })}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </SettingRow>

              <SettingRow title="参考图输入精度" desc="高精模式保留更多产品纹理与细节">
                <select
                  className="pcc-select"
                  value={config.edit.media_resolution}
                  onChange={e => void savePatch({ edit: { ...config.edit, media_resolution: e.target.value } })}
                >
                  <option value="auto">自动</option>
                  <option value="low">low</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                  <option value="ultra_high">ultra_high</option>
                </select>
              </SettingRow>
            </div>
          )}

          {group === 'product' && (
            <div>
              <SettingRow title="商品图默认生图模型" desc="自动模式将在积分充裕时选 Seedream 5.5，预算偏紧时切 GPT Image 2.6 Ext">
                <select
                  className="pcc-select"
                  value={config.productSkill.model}
                  onChange={e => void savePatch({ productSkill: { ...config.productSkill, model: e.target.value } })}
                >
                  <option value="auto">智能按积分推荐（推荐）</option>
                  <option value="seedream-5-5">Seedream 5.5</option>
                  <option value="gpt-image-2.6-ext">GPT Image 2.6 Ext</option>
                  <option value="nano-banana-3-ext">Nano Banana 3 Ext</option>
                  {imageModels
                    .filter(m => !['seedream-5-5', 'gpt-image-2.6-ext', 'nano-banana-3-ext'].includes(m.id))
                    .map(m => (
                      <option key={m.id} value={m.id}>{m.display_name}</option>
                    ))}
                </select>
              </SettingRow>

              <SettingRow title="商品图默认清晰度">
                <div className="pcc-seg-track">
                  {(['1K', '2K', '4K'] as const).map(r => (
                    <button
                      key={r}
                      type="button"
                      className="pcc-seg-item"
                      style={{ padding: '4px 12px', fontSize: 12 }}
                      data-active={config.productSkill.resolution === r}
                      onClick={() => void savePatch({ productSkill: { ...config.productSkill, resolution: r } })}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </SettingRow>
            </div>
          )}

          {group === 'tools' && (
            <div>
              <SettingRow title="智能抠图默认模型">
                <input
                  className="pcc-input"
                  value={config.tools.matting}
                  onChange={e => void savePatch({ tools: { ...config.tools, matting: e.target.value } })}
                />
              </SettingRow>

              <SettingRow title="高清放大默认模型">
                <select
                  className="pcc-select"
                  value={config.tools.upscale}
                  onChange={e => void savePatch({ tools: { ...config.tools, upscale: e.target.value } })}
                >
                  <option value="tool-upscale">高清超分放大 (tool-upscale)</option>
                  <option value="nano-banana-3-ext-upscale">AI 无损超分特价版</option>
                  <option value="gemini-nano-banana-3-upscale">AI 无损超分标准版</option>
                </select>
              </SettingRow>

              <SettingRow title="默认放大倍数">
                <div className="pcc-seg-track">
                  {[2, 3, 4].map(scale => (
                    <button
                      key={scale}
                      type="button"
                      className="pcc-seg-item pcc-num"
                      style={{ padding: '4px 12px', fontSize: 12 }}
                      data-active={config.tools.upscale_scale === scale}
                      onClick={() => void savePatch({ tools: { ...config.tools, upscale_scale: scale } })}
                    >
                      {scale}×
                    </button>
                  ))}
                </div>
              </SettingRow>

              <SettingRow title="智能消除默认模型">
                <input
                  className="pcc-input"
                  value={config.tools.eraser}
                  onChange={e => void savePatch({ tools: { ...config.tools, eraser: e.target.value } })}
                />
              </SettingRow>

              <SettingRow title="图层拆解默认模型">
                <input
                  className="pcc-input"
                  value={config.tools.layers}
                  onChange={e => void savePatch({ tools: { ...config.tools, layers: e.target.value } })}
                />
              </SettingRow>

              <SettingRow title="可编辑 SVG 默认模型">
                <input
                  className="pcc-input"
                  value={config.tools.svg}
                  onChange={e => void savePatch({ tools: { ...config.tools, svg: e.target.value } })}
                />
              </SettingRow>
            </div>
          )}

          {group === 'video' && (
            <div>
              <SettingRow title="默认视频模型">
                <select
                  className="pcc-select"
                  value={config.video.model}
                  onChange={e => void savePatch({ video: { ...config.video, model: e.target.value } })}
                >
                  {videoModels.length === 0 && (
                    <>
                      <option value="seedance-2.5">Seedance 2.5（推荐默认）</option>
                      <option value="happywan">HappyWan</option>
                      <option value="MiniMax-H3">MiniMax H3</option>
                    </>
                  )}
                  {videoModels.map(m => (
                    <option key={m.id} value={m.id}>{m.display_name} ({m.id})</option>
                  ))}
                </select>
              </SettingRow>

              <SettingRow title="默认画幅比例">
                <select
                  className="pcc-select"
                  value={config.video.aspect_ratio}
                  onChange={e => void savePatch({ video: { ...config.video, aspect_ratio: e.target.value } })}
                >
                  {['16:9', '9:16', '1:1', '4:3', '3:4'].map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </SettingRow>

              <SettingRow title="默认视频清晰度">
                <div className="pcc-seg-track">
                  {['480p', '720p', '1080p'].map(r => (
                    <button
                      key={r}
                      type="button"
                      className="pcc-seg-item"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      data-active={config.video.resolution === r}
                      onClick={() => void savePatch({ video: { ...config.video, resolution: r } })}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </SettingRow>

              <SettingRow title="默认时长（秒）">
                <input
                  type="number"
                  min={1}
                  max={45}
                  className="pcc-input pcc-num"
                  style={{ width: 90 }}
                  value={config.video.duration}
                  onChange={e => void savePatch({ video: { ...config.video, duration: Number(e.target.value) || 5 } })}
                />
              </SettingRow>

              <SettingRow title="对话执行模式" desc="等待模式会通过 SSE 实时追踪到出片后再返回给模型">
                <select
                  className="pcc-select"
                  value={config.video.wait_mode}
                  onChange={e => void savePatch({ video: { ...config.video, wait_mode: e.target.value as 'wait' | 'async' } })}
                >
                  <option value="wait">等待生成完成</option>
                  <option value="async">提交后立即返回（后台生成）</option>
                </select>
              </SettingRow>

              {renderSchemaOverrideRows(
                activeVideoModel,
                config.modelOverrides[config.video.model] ?? {},
                (k, v) => updateOverride(config.video.model, k, v),
              )}
            </div>
          )}

          {group === 'audio' && (
            <div>
              <SettingRow title="默认音频模型">
                <select
                  className="pcc-select"
                  value={config.audio.model}
                  onChange={e => void savePatch({ audio: { ...config.audio, model: e.target.value } })}
                >
                  {audioModels.length === 0 && (
                    <>
                      <option value="seed-audio-1.5">Seed Audio 1.5</option>
                      <option value="seed-audio-1.0">Seed Audio 1.0</option>
                    </>
                  )}
                  {audioModels.map(m => (
                    <option key={m.id} value={m.id}>{m.display_name} ({m.id})</option>
                  ))}
                </select>
              </SettingRow>

              <SettingRow title="默认音色 ID" desc="可留空，或在对话中临时检索音色库">
                <input
                  className="pcc-input"
                  placeholder="例如：zh_female_qingxin"
                  value={config.audio.voice_id}
                  onChange={e => void savePatch({ audio: { ...config.audio, voice_id: e.target.value } })}
                />
              </SettingRow>
            </div>
          )}

          {group === 'storage' && (
            <div>
              <SettingRow title="生成文件落盘策略">
                <select
                  className="pcc-select"
                  value={config.saveStrategy}
                  onChange={e => void savePatch({ saveStrategy: e.target.value as 'workspace' | 'cache_only' })}
                >
                  <option value="workspace">自动保存到当前工作区目录</option>
                  <option value="cache_only">仅存插件缓存，按需手动导出</option>
                </select>
              </SettingRow>

              <SettingRow title="工作区输出子目录">
                <input
                  className="pcc-input"
                  value={config.workspaceDir}
                  onChange={e => void savePatch({ workspaceDir: e.target.value })}
                />
              </SettingRow>

              <SettingRow title="对话高消耗确认阈值（积分）" desc="单次预计超过该积分会先弹窗确认；设为 0 则关闭确认">
                <input
                  type="number"
                  min={0}
                  max={10000}
                  className="pcc-input pcc-num"
                  style={{ width: 100 }}
                  value={config.approvalCreditThreshold}
                  onChange={e => void savePatch({ approvalCreditThreshold: Number(e.target.value) || 0 })}
                />
              </SettingRow>

              <SettingRow title="本地缓存上限（MB）">
                <input
                  type="number"
                  min={128}
                  max={20480}
                  className="pcc-input pcc-num"
                  style={{ width: 100 }}
                  value={config.cacheMaxMb}
                  onChange={e => void savePatch({ cacheMaxMb: Number(e.target.value) || 2048 })}
                />
              </SettingRow>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
