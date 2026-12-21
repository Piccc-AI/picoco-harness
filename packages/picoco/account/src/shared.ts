import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

export type PicocoSiteRegion = 'cn' | 'global'

export const PICOCO_CN_ORIGIN = 'https://picccai.cn'
export const PICOCO_GLOBAL_ORIGIN = 'https://piccc.ai'
export const PICOCO_CLIENT_ID = 'picoco-harness'
export const PICOCO_CLIENT_NAME = 'Picoco Harness'
export const PICOCO_CREDENTIAL_REF = 'PICOCO_API_KEY'
export const PICOCO_LEGACY_CREDENTIAL_REF = 'PICCC_CN_API_KEY'

const LEAK_REGEX =
  /\b(evolink|apimart|tokenpad|apikey\.fun|volcengine|dashscope|viapi)\b|火山方舟|阿里云百炼|多通道容灾|高可用聚合|优先直连|官方通道|特价渠道|上游路由|上游繁忙|暂未提交上游|路由/i

export function sanitizePublicText(raw: string | undefined | null): string {
  if (!raw) return ''
  if (!LEAK_REGEX.test(raw)) return raw
  return raw
    .replace(/（[^）]*(?:evolink|apimart|tokenpad|apikey\.fun|volcengine|dashscope|viapi|火山方舟|阿里云|容灾|通道|路由|上游)[^）]*）/gi, '')
    .replace(/\([^)]*(?:evolink|apimart|tokenpad|apikey\.fun|volcengine|dashscope|viapi|route|failover|channel)[^)]*\)/gi, '')
    .replace(/\b(?:evolink|apimart|tokenpad|apikey\.fun|volcengine|dashscope|viapi)\b/gi, 'Piccc')
    .replace(/火山方舟|阿里云百炼/gi, 'Piccc')
    .replace(/多通道容灾/g, '高稳定引擎')
    .replace(/高可用聚合/g, '高性能引擎')
    .replace(/优先直连/g, '高速引擎')
    .replace(/官方通道/g, '官方版')
    .replace(/特价渠道/g, '特价版')
    .replace(/上游路由/g, '模型')
    .replace(/上游繁忙/g, '算力繁忙')
    .replace(/暂未提交上游/g, '暂未提交')
    .replace(/路由/g, '模型')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function resolvePicocoHome(): string {
  const envHome = process.env.PICOCO_HOME?.trim() || process.env.DSH_HOME?.trim()
  return envHome ? resolve(envHome) : join(homedir(), '.picoco-harness')
}

export function resolvePicocoAccountDir(): string {
  return join(resolvePicocoHome(), 'picoco')
}

export function resolveOriginForRegion(region: PicocoSiteRegion): string {
  const override = process.env.PICCC_BASE_URL?.trim()
  if (override && /^https?:\/\//i.test(override)) {
    return override.replace(/\/+$/, '')
  }
  return region === 'global' ? PICOCO_GLOBAL_ORIGIN : PICOCO_CN_ORIGIN
}

export function atomicWriteJson(filePath: string, data: unknown, mode = 0o600): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode })
  renameSync(tmp, filePath)
}

export function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!existsSync(filePath)) return fallback
    return JSON.parse(readFileSync(filePath, 'utf8')) as T
  } catch {
    return fallback
  }
}

export interface PicocoFreeQuotaItem {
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

export interface PicocoAccountBalanceSnapshot {
  user_id: string
  available_credits: number
  reserved_credits: number
  profile?: {
    display_name: string
    avatar_url?: string | null
  } | null
  free_quotas?: PicocoFreeQuotaItem[]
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

export interface PicocoBootstrapPayload {
  client_id: string
  site: {
    region: PicocoSiteRegion
    origin: string
    api_origin: string
    default_locale: string
  }
  default_provider: string
  default_model_id: string
  recommended_models: Array<{
    id: string
    display_name: string
    short_label?: string
    badge?: string
    discount_label?: string | null
    is_special_offer?: boolean
    preferred_protocol?: string
    feature_tags?: string[]
    chat_capabilities?: Record<string, unknown> | null
  }>
  tools?: Record<string, { enabled: boolean; path: string }>
  mcp?: { url: string; transport: string }
  mirrors?: { npm_registry: string }
  updates?: { min_supported_version: string; latest_version: string; download_url: string }
}

export type PicocoAuthPhase =
  | 'unauthenticated'
  | 'pending'
  | 'authorized'
  | 'denied'
  | 'expired'
  | 'error'

export interface PicocoAccountState {
  phase: PicocoAuthPhase
  authorized: boolean
  siteRegion: PicocoSiteRegion
  baseUrl: string
  authMode?: 'pkce' | 'device' | 'manual'
  verificationUri?: string
  userCode?: string
  account: PicocoAccountBalanceSnapshot | null
  error?: string
}

export interface PicocoAccountServiceApi {
  readonly state: PicocoAccountState
  getState(): PicocoAccountState
  getBaseUrl(): string
  getSiteRegion(): PicocoSiteRegion
  isAuthorized(): boolean
  getApiKey(): Promise<string | null>
  initialize(): Promise<PicocoAccountState>
  refreshAccount(): Promise<PicocoAccountState>
  fetchBootstrap(forceRefresh?: boolean): Promise<PicocoBootstrapPayload | null>
  setSiteRegion(region: PicocoSiteRegion): Promise<PicocoAccountState>
  startPkceLogin(options?: { preferDeepLink?: boolean; openBrowser?: boolean }): Promise<PicocoAccountState & { browserLaunched?: boolean }>
  startDeviceLogin(options?: { openBrowser?: boolean }): Promise<PicocoAccountState & { browserLaunched?: boolean }>
  handleAuthCallbackUrl(rawUrl: string): Promise<{ ok: boolean; error?: string; state: PicocoAccountState }>
  setManualApiKey(apiKey: string): Promise<PicocoAccountState>
  logout(): Promise<PicocoAccountState>
  subscribe(listener: (state: PicocoAccountState) => void): () => void
}
