import type { PicccModelContract, PicccPluginConfig, PicccSchemaProperty } from '../shared/types.ts'

export type GenerationDefaultsCategory = 'image' | 'edit' | 'video' | 'audio' | 'tool'

export interface ResolvedGenerationRequest {
  model: string
  params: Record<string, unknown>
  warnings: string[]
}

export function resolveEffectiveModel(
  category: GenerationDefaultsCategory,
  explicitModel: string | undefined,
  config: PicccPluginConfig,
  catalogModels: PicccModelContract[] = [],
  toolKind?: 'matting' | 'upscale' | 'eraser' | 'layers' | 'svg',
): string {
  let candidate = explicitModel?.trim()
  if (!candidate) {
    if (category === 'image') {
      candidate = config.image.model
    } else if (category === 'edit') {
      candidate = config.edit.model === 'inherit' || !config.edit.model ? config.image.model : config.edit.model
    } else if (category === 'video') {
      candidate = config.video.model
    } else if (category === 'audio') {
      candidate = config.audio.model
    } else if (category === 'tool') {
      candidate = toolKind ? config.tools[toolKind] : config.tools.matting
    }
  }

  if (!candidate) {
    candidate = category === 'video' ? 'seedance-2.5' : category === 'audio' ? 'seed-audio-1.5' : 'nano-banana-3-ext'
  }

  if (catalogModels.length > 0) {
    const candidateLower = candidate.toLowerCase()
    const matched = catalogModels.find(
      m => m.id.toLowerCase() === candidateLower,
    )
    if (matched) return matched.id

    // Fallback cleanly if configured model is temporarily unavailable
    const sameCat = catalogModels.find(m => m.category === (category === 'edit' ? 'image' : category))
    if (sameCat) return sameCat.id
  }

  return candidate
}

function getCategoryDefaults(
  category: GenerationDefaultsCategory,
  config: PicccPluginConfig,
): Record<string, unknown> {
  if (category === 'image') {
    return {
      aspect_ratio: config.image.aspect_ratio,
      resolution: config.image.resolution,
      n: config.image.n,
      output_format: config.image.output_format,
      background: config.image.background,
      web_search: config.image.web_search,
      image_search: config.image.image_search,
    }
  }
  if (category === 'edit') {
    return {
      aspect_ratio: config.image.aspect_ratio,
      resolution: config.edit.resolution || config.image.resolution,
      n: config.image.n,
      output_format: config.image.output_format,
      media_resolution: config.edit.media_resolution,
    }
  }
  if (category === 'video') {
    return {
      aspect_ratio: config.video.aspect_ratio,
      resolution: config.video.resolution,
      duration: config.video.duration,
      generate_audio: config.video.generate_audio,
    }
  }
  if (category === 'audio') {
    return {
      ...(config.audio.voice_id ? { voice_id: config.audio.voice_id } : {}),
      with_subtitles: config.audio.with_subtitles,
    }
  }
  return {}
}

function matchEnumValue(
  raw: unknown,
  allowed: Array<string | number>,
): string | number | undefined {
  if (allowed.includes(raw as string | number)) return raw as string | number
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase()
    const hit = allowed.find(a => String(a).toLowerCase() === lower)
    if (hit !== undefined) return hit
  }
  return undefined
}

function clampProperty(
  key: string,
  val: unknown,
  prop: PicccSchemaProperty,
  warnings: string[],
  isExplicit: boolean,
): unknown {
  if (val === undefined || val === null || val === '') return undefined

  if (Array.isArray(prop.enum) && prop.enum.length > 0) {
    const matched = matchEnumValue(val, prop.enum)
    if (matched !== undefined) return matched
    const fallback = prop.default !== undefined ? prop.default : prop.enum[0]
    if (isExplicit || val !== fallback) {
      warnings.push(`参数 ${key}=${String(val)} 不受当前模型支持，已自动调整为 ${String(fallback)}`)
    }
    return fallback
  }

  if (prop.type === 'integer' || prop.type === 'number') {
    let num = typeof val === 'number' ? val : Number(val)
    if (!Number.isFinite(num)) {
      return prop.default
    }
    if (prop.type === 'integer') num = Math.round(num)
    if (typeof prop.minimum === 'number' && num < prop.minimum) {
      if (isExplicit) warnings.push(`参数 ${key}=${num} 小于最小值 ${prop.minimum}，已调整`)
      num = prop.minimum
    }
    if (typeof prop.maximum === 'number' && num > prop.maximum) {
      if (isExplicit) warnings.push(`参数 ${key}=${num} 超过上限 ${prop.maximum}，已调整`)
      num = prop.maximum
    }
    return num
  }

  if (prop.type === 'boolean') {
    if (typeof val === 'boolean') return val
    if (val === 'true' || val === '1') return true
    if (val === 'false' || val === '0') return false
    return prop.default
  }

  return val
}

export function resolveGenerationParams(
  category: GenerationDefaultsCategory,
  explicitParams: Record<string, unknown>,
  config: PicccPluginConfig,
  modelContract?: PicccModelContract | null,
): ResolvedGenerationRequest {
  const model = resolveEffectiveModel(
    category,
    typeof explicitParams.model === 'string' ? explicitParams.model : undefined,
    config,
    modelContract ? [modelContract] : [],
  )

  const warnings: string[] = []
  const catDefaults = getCategoryDefaults(category, config)
  const modelOverride = config.modelOverrides[model] ?? {}
  const explicitKeys = new Set(
    Object.entries(explicitParams)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k]) => k),
  )

  const mergedRaw: Record<string, unknown> = {
    ...catDefaults,
    ...modelOverride,
  }
  for (const [k, v] of Object.entries(explicitParams)) {
    if (k === 'model') continue
    if (v !== undefined && v !== null && v !== '') {
      mergedRaw[k] = v
    }
  }

  const props = modelContract?.parameters?.input_schema?.properties
  if (!props) {
    return { model, params: mergedRaw, warnings }
  }

  const finalParams: Record<string, unknown> = {}
  // Validate every merged key that exists in model input_schema
  for (const [key, prop] of Object.entries(props)) {
    if (key === 'prompt' || key === 'model') continue
    if (key in mergedRaw) {
      const clamped = clampProperty(key, mergedRaw[key], prop, warnings, explicitKeys.has(key))
      if (clamped !== undefined) {
        finalParams[key] = clamped
      }
    } else if (prop.default !== undefined && prop.default !== null && prop.default !== '') {
      finalParams[key] = prop.default
    }
  }

  // Enforce transparent background requires PNG/WebP, never JPEG
  if (
    finalParams.background === 'transparent' &&
    typeof finalParams.output_format === 'string' &&
    finalParams.output_format.toLowerCase() === 'jpeg'
  ) {
    finalParams.output_format = 'png'
    warnings.push('透明背景自动切换输出格式为 PNG。')
  }

  return { model, params: finalParams, warnings }
}
