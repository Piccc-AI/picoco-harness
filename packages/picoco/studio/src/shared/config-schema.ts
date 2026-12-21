import type { PicccPluginConfig, PicccPresetItem } from './types.ts'

export const PICCC_CN_ORIGIN = 'https://picccai.cn'
export const PICCC_CLIENT_ID = 'dsh-piccc'
export const PICCC_CLIENT_NAME = 'Picoco Harness'
export const PICCC_MAIN_PANEL_ID = 'piccc-studio'
export const PICCC_RIGHT_TAB_ID = 'piccc-session-media'

export const DEFAULT_PRESETS: PicccPresetItem[] = [
  {
    id: 'preset-hero-1x1',
    name: '1:1 电商主图',
    category: 'image',
    params: { aspect_ratio: '1:1', resolution: '2K', output_format: 'png' },
  },
  {
    id: 'preset-detail-3x4',
    name: '3:4 详情 / 小红书',
    category: 'image',
    params: { aspect_ratio: '3:4', resolution: '2K', output_format: 'png' },
  },
  {
    id: 'preset-banner-16x9',
    name: '16:9 横版海报',
    category: 'image',
    params: { aspect_ratio: '16:9', resolution: '2K', output_format: 'png' },
  },
  {
    id: 'preset-transparent-png',
    name: '透明底贴纸 / 图标',
    category: 'image',
    params: { aspect_ratio: '1:1', resolution: '2K', background: 'transparent', output_format: 'png' },
  },
  {
    id: 'preset-video-5s',
    name: '5s 16:9 演示视频',
    category: 'video',
    params: { aspect_ratio: '16:9', resolution: '720p', duration: 5 },
  },
]

export const BUILTIN_CONFIG_DEFAULTS: PicccPluginConfig = {
  image: {
    model: 'nano-banana-3-ext',
    aspect_ratio: 'auto',
    resolution: '2K',
    n: 1,
    output_format: 'png',
    background: 'auto',
    web_search: false,
    image_search: false,
  },
  edit: {
    model: 'inherit',
    resolution: '2K',
    media_resolution: 'auto',
  },
  video: {
    model: 'seedance-2.5',
    aspect_ratio: '16:9',
    resolution: '720p',
    duration: 5,
    generate_audio: true,
    wait_mode: 'wait',
    max_wait_sec: 300,
  },
  audio: {
    model: 'seed-audio-1.5',
    voice_id: '',
    with_subtitles: false,
  },
  tools: {
    matting: 'tool-matting',
    upscale: 'tool-upscale',
    upscale_scale: 2,
    eraser: 'tool-eraser',
    layers: 'tool-layers',
    svg: 'gemini-nano-banana-3-svg',
  },
  productSkill: {
    model: 'auto',
    resolution: '2K',
  },
  modelOverrides: {},
  saveStrategy: 'workspace',
  workspaceDir: '.piccc-outputs',
  filenameTemplate: '{date}_{kind}_{slug}_{id}',
  cacheMaxMb: 2048,
  approvalCreditThreshold: 50,
  presets: DEFAULT_PRESETS,
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function str(v: unknown, fallback: string, maxLen = 120): string {
  if (typeof v !== 'string') return fallback
  const trimmed = v.trim()
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : fallback
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback
}

function intRange(v: unknown, fallback: number, min: number, max: number): number {
  const num = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(num)) return fallback
  return Math.max(min, Math.min(max, Math.round(num)))
}

export function cloneDefaultConfig(): PicccPluginConfig {
  return JSON.parse(JSON.stringify(BUILTIN_CONFIG_DEFAULTS)) as PicccPluginConfig
}

export function normalizePluginConfig(raw: unknown): PicccPluginConfig {
  const base = cloneDefaultConfig()
  if (!isRecord(raw)) return base

  if (isRecord(raw.image)) {
    base.image.model = str(raw.image.model, base.image.model)
    base.image.aspect_ratio = str(raw.image.aspect_ratio, base.image.aspect_ratio, 24)
    base.image.resolution = str(raw.image.resolution, base.image.resolution, 24)
    base.image.n = intRange(raw.image.n, base.image.n, 1, 8)
    base.image.output_format = str(raw.image.output_format, base.image.output_format, 16)
    base.image.background = str(raw.image.background, base.image.background, 24)
    base.image.web_search = bool(raw.image.web_search, base.image.web_search)
    base.image.image_search = bool(raw.image.image_search, base.image.image_search)
  }

  if (isRecord(raw.edit)) {
    base.edit.model = str(raw.edit.model, base.edit.model)
    base.edit.resolution = str(raw.edit.resolution, base.edit.resolution, 24)
    base.edit.media_resolution = str(raw.edit.media_resolution, base.edit.media_resolution, 24)
  }

  if (isRecord(raw.video)) {
    base.video.model = str(raw.video.model, base.video.model)
    base.video.aspect_ratio = str(raw.video.aspect_ratio, base.video.aspect_ratio, 24)
    base.video.resolution = str(raw.video.resolution, base.video.resolution, 24)
    base.video.duration = intRange(raw.video.duration, base.video.duration, 1, 60)
    base.video.generate_audio = bool(raw.video.generate_audio, base.video.generate_audio)
    base.video.wait_mode = raw.video.wait_mode === 'async' ? 'async' : 'wait'
    base.video.max_wait_sec = intRange(raw.video.max_wait_sec, base.video.max_wait_sec, 10, 600)
  }

  if (isRecord(raw.audio)) {
    base.audio.model = str(raw.audio.model, base.audio.model)
    base.audio.voice_id = typeof raw.audio.voice_id === 'string' ? raw.audio.voice_id.trim().slice(0, 120) : base.audio.voice_id
    base.audio.with_subtitles = bool(raw.audio.with_subtitles, base.audio.with_subtitles)
  }

  if (isRecord(raw.tools)) {
    base.tools.matting = str(raw.tools.matting, base.tools.matting)
    base.tools.upscale = str(raw.tools.upscale, base.tools.upscale)
    base.tools.upscale_scale = intRange(raw.tools.upscale_scale, base.tools.upscale_scale, 2, 4)
    base.tools.eraser = str(raw.tools.eraser, base.tools.eraser)
    base.tools.layers = str(raw.tools.layers, base.tools.layers)
    base.tools.svg = str(raw.tools.svg, base.tools.svg)
  }

  if (isRecord(raw.productSkill)) {
    base.productSkill.model = str(raw.productSkill.model, base.productSkill.model)
    base.productSkill.resolution = str(raw.productSkill.resolution, base.productSkill.resolution, 24)
  }

  if (isRecord(raw.modelOverrides)) {
    const cleanOverrides: Record<string, Record<string, unknown>> = {}
    for (const [modelCode, params] of Object.entries(raw.modelOverrides)) {
      if (isRecord(params) && modelCode.trim()) {
        cleanOverrides[modelCode.trim()] = { ...params }
      }
    }
    base.modelOverrides = cleanOverrides
  }

  base.saveStrategy = raw.saveStrategy === 'cache_only' ? 'cache_only' : 'workspace'
  base.workspaceDir = str(raw.workspaceDir, base.workspaceDir, 120)
  base.filenameTemplate = str(raw.filenameTemplate, base.filenameTemplate, 120)
  base.cacheMaxMb = intRange(raw.cacheMaxMb, base.cacheMaxMb, 128, 20480)
  base.approvalCreditThreshold = intRange(raw.approvalCreditThreshold, base.approvalCreditThreshold, 0, 10000)

  if (Array.isArray(raw.presets)) {
    const valid = raw.presets
      .filter((p): p is Record<string, unknown> => isRecord(p) && typeof p.id === 'string' && typeof p.name === 'string')
      .slice(0, 30)
      .map((p): PicccPresetItem => {
        const category: PicccPresetItem['category'] =
          p.category === 'video' || p.category === 'audio' || p.category === 'tool' ? p.category : 'image'
        return {
          id: String(p.id).slice(0, 64),
          name: String(p.name).slice(0, 64),
          category,
          ...(typeof p.model === 'string' && p.model.trim() ? { model: p.model.trim() } : {}),
          params: isRecord(p.params) ? { ...p.params } : {},
          ...(typeof p.promptPrefix === 'string' && p.promptPrefix ? { promptPrefix: p.promptPrefix.slice(0, 400) } : {}),
        }
      })
    if (valid.length > 0) base.presets = valid
  }

  return base
}

export function mergePluginConfig(current: PicccPluginConfig, patch: unknown): PicccPluginConfig {
  if (!isRecord(patch)) return current
  return normalizePluginConfig({
    ...current,
    ...patch,
    image: isRecord(patch.image) ? { ...current.image, ...patch.image } : current.image,
    edit: isRecord(patch.edit) ? { ...current.edit, ...patch.edit } : current.edit,
    video: isRecord(patch.video) ? { ...current.video, ...patch.video } : current.video,
    audio: isRecord(patch.audio) ? { ...current.audio, ...patch.audio } : current.audio,
    tools: isRecord(patch.tools) ? { ...current.tools, ...patch.tools } : current.tools,
    productSkill: isRecord(patch.productSkill) ? { ...current.productSkill, ...patch.productSkill } : current.productSkill,
    modelOverrides: isRecord(patch.modelOverrides)
      ? { ...current.modelOverrides, ...patch.modelOverrides }
      : current.modelOverrides,
  })
}
