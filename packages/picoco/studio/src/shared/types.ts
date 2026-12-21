export type PicccMediaCategory = 'image' | 'video' | 'audio' | 'tool' | 'chat'

export type PicccImageToolSlug = 'matting' | 'upscale' | 'eraser' | 'layers' | 'svg'

export type PicccAuthPhase =
  | 'unauthenticated'
  | 'pending'
  | 'authorized'
  | 'denied'
  | 'expired'
  | 'error'

export interface PicccFreeQuotaItem {
  rule_code: string
  name: string
  badge: string
  target_category: string
  target_codes: string[]
  quota_mode: string
  period_type: string
  limit: number
  used: number
  remaining: number
  reset_at_utc: string
}

export interface PicccAccountSnapshot {
  user_id: string
  available_credits: number
  reserved_credits: number
  profile?: {
    display_name: string
    avatar_url?: string | null
  } | null
  free_quotas?: PicccFreeQuotaItem[]
  tier?: {
    code: string
    name: string
    name_en?: string
    discount_rate: number
  }
  limits?: {
    open_api_rpm: number
    max_concurrency: number
    max_video_concurrency: number
    api_key_budget_limit?: number | null
    api_key_spent_credits?: number | null
  }
}

export interface PicccModelContract {
  id: string
  object: string
  category: PicccMediaCategory
  display_name: string
  description?: string
  badge?: string
  feature_tags?: string[]
  capability_tags?: string[]
  billing_mode?: string
  is_special_offer?: boolean
  discount_eligible?: boolean
  base_credits?: number
  currency?: string
  endpoints?: Array<{ method: string; path: string; mode: string; description?: string }>
  supported_endpoint_types?: string[]
  parameters?: {
    schema_version?: string
    input_schema?: {
      type?: string
      properties?: Record<string, PicccSchemaProperty>
      required?: string[]
    }
    output_schema?: Record<string, unknown>
    constraints?: string[]
    request_example?: Record<string, unknown>
  }
  pricing?: {
    currency?: string
    billing_mode?: string
    base_credits?: number
    discount_eligible?: boolean
    rules?: Record<string, unknown>
  }
}

export interface PicccSchemaProperty {
  type?: string
  default?: unknown
  enum?: Array<string | number>
  minimum?: number
  maximum?: number
  description?: string
  'x-aliases'?: string[]
}

export interface PicccTaskOutputImage {
  asset_id: string
  url: string
  thumb_url?: string | null
  width?: number | null
  height?: number | null
  mime_type?: string | null
  label?: string | null
}

export interface PicccTaskOutputVideo {
  asset_id: string
  url: string
  cover_url?: string | null
  duration_ms?: number | null
  width?: number | null
  height?: number | null
  mime_type?: string | null
  label?: string | null
}

export interface PicccTaskOutputAudio {
  asset_id: string
  url: string
  duration_ms?: number | null
  mime_type?: string | null
  label?: string | null
  stem?: string | null
}

export interface PicccTaskTypedOutput {
  kind: 'image' | 'layered_image' | 'svg' | 'video' | 'audio' | 'tool'
  images?: PicccTaskOutputImage[]
  composite?: PicccTaskOutputImage | null
  layers?: Array<PicccTaskOutputImage & { index?: number }>
  svgs?: Array<{
    asset_id: string
    url: string
    preview_url?: string | null
    width?: number | null
    height?: number | null
    mime_type?: string
  }>
  videos?: PicccTaskOutputVideo[]
  last_frame?: PicccTaskOutputImage | null
  audios?: PicccTaskOutputAudio[]
  subtitles?: Array<{ asset_id: string; url: string; label?: string; mime_type?: string }>
  muxed_video?: PicccTaskOutputVideo | null
  primary_url?: string | null
  items?: Array<{
    asset_id: string
    url: string
    thumb_url?: string | null
    media_kind?: string
    width?: number | null
    height?: number | null
    mime_type?: string | null
    label?: string | null
  }>
}

export interface PicccTaskDto {
  id: string
  object?: string
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  raw_state?: string
  progress: number
  category: string
  model: string
  prompt: string
  result_urls: string[]
  output?: PicccTaskTypedOutput | null
  credits?: {
    reserved?: number | null
    settled?: number | null
    refunded?: number | null
  }
  error?: {
    code: string
    numeric_code?: number
    message: string
    retryable?: boolean
  } | null
  created_at: string
  updated_at?: string
  completed_at?: string | null
  // Client-enriched convenience fields
  local_files?: LocalMediaEntry[]
}

export interface PicccCloudAssetDto {
  id: string
  title?: string | null
  media_kind: 'image' | 'video' | 'audio' | string
  mime_type: string
  size_bytes: number
  width?: number | null
  height?: number | null
  duration_ms?: number | null
  url: string
  thumb_url?: string | null
  thumb_sm_url?: string | null
  saved_to_library: boolean
  is_favorite: boolean
  source: 'upload' | 'generated' | string
  created_at: string
}

export interface LocalMediaEntry {
  id: string
  assetId?: string
  taskId?: string
  sessionId?: string
  kind: 'image' | 'video' | 'audio' | 'svg'
  mimeType: string
  modelCode?: string
  prompt?: string
  title?: string
  localPath: string
  workspacePath?: string
  remoteUrl?: string
  proxyUrl: string
  width?: number | null
  height?: number | null
  durationMs?: number | null
  parentAssetId?: string
  createdAt: string
  sizeBytes: number
}

export interface PicccPresetItem {
  id: string
  name: string
  category: 'image' | 'video' | 'audio' | 'tool'
  model?: string
  params: Record<string, unknown>
  promptPrefix?: string
}

export interface PicccPluginConfig {
  image: {
    model: string
    aspect_ratio: string
    resolution: string
    n: number
    output_format: string
    background: string
    web_search: boolean
    image_search: boolean
  }
  edit: {
    model: string // 'inherit' or specific model_code
    resolution: string
    media_resolution: string
  }
  video: {
    model: string
    aspect_ratio: string
    resolution: string
    duration: number
    generate_audio: boolean
    wait_mode: 'wait' | 'async'
    max_wait_sec: number
  }
  audio: {
    model: string
    voice_id: string
    with_subtitles: boolean
  }
  tools: {
    matting: string
    upscale: string
    upscale_scale: number
    eraser: string
    layers: string
    svg: string
  }
  productSkill: {
    model: string // 'auto' or specific model_code
    resolution: string
  }
  modelOverrides: Record<string, Record<string, unknown>>
  saveStrategy: 'workspace' | 'cache_only'
  workspaceDir: string
  filenameTemplate: string
  cacheMaxMb: number
  approvalCreditThreshold: number
  presets: PicccPresetItem[]
}

export interface PicccAuthStatusPayload {
  phase: PicccAuthPhase
  authorized: boolean
  verificationUri?: string
  userCode?: string
  error?: string
  account?: PicccAccountSnapshot | null
}

export interface PicccHostStatePayload {
  baseUrl: string
  auth: PicccAuthStatusPayload
  config: PicccPluginConfig
  activeTasks: PicccTaskDto[]
  recentLocalMedia: LocalMediaEntry[]
}
