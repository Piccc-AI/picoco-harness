import { randomUUID } from 'node:crypto'
import { PICCC_CLIENT_ID, PICCC_CLIENT_NAME, PICCC_CN_ORIGIN } from '../shared/config-schema.ts'
import type {
  PicccAccountSnapshot,
  PicccCloudAssetDto,
  PicccModelContract,
  PicccTaskDto,
} from '../shared/types.ts'
import { sanitizePublicText } from './storage.ts'

export class PicccApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(sanitizePublicText(message) || code)
    this.status = status
    this.code = code
  }
}

export interface DeviceAuthStartResponse {
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresIn: number
  interval: number
  autoApprove?: boolean
}

export interface DeviceTokenResponse {
  status: 'pending' | 'approved' | 'denied' | 'expired' | 'consumed' | 'invalid'
  apiKey?: string | null
}

export interface QuoteResponse {
  model: string
  tier_code: string
  base_credits: number
  discount_rate: number
  estimated_credits: number
  finalCredits?: number
  currency: string
  billing_mode: string
  is_special_offer?: boolean
}

export interface UploadedFileDto {
  id: string
  fileId?: string
  filename: string
  mediaKind: string
  mimeType: string
  bytes: number
  url: string
  expiresAt: string
  deduplicated?: boolean
}

export interface CloudAssetsListResponse {
  data: PicccCloudAssetDto[]
  has_more: boolean
  total_bytes: number
  summary?: Record<string, number>
}

export function resolvePicccOrigin(): string {
  const override = process.env.PICCC_BASE_URL?.trim()
  if (override && /^https?:\/\//i.test(override)) {
    return override.replace(/\/+$/, '')
  }
  return PICCC_CN_ORIGIN
}

export class PicccClient {
  private readonly getApiKey: () => Promise<string | null>
  private readonly getBaseUrl: () => string
  private readonly allowedMediaHosts = new Set<string>([
    'picccai.cn',
    'www.picccai.cn',
    'api.picccai.cn',
    'cdn.picccai.cn',
    'piccc.ai',
    'www.piccc.ai',
    'api.piccc.ai',
    'cdn.piccc.ai',
  ])
  private modelsCache: { at: number; items: PicccModelContract[] } | null = null
  private readonly schemaCache = new Map<string, { at: number; contract: PicccModelContract }>()

  constructor(getApiKey: () => Promise<string | null>, getBaseUrl: () => string = resolvePicccOrigin) {
    this.getApiKey = getApiKey
    this.getBaseUrl = getBaseUrl
    try {
      const originHost = new URL(this.getBaseUrl()).hostname.toLowerCase()
      this.allowedMediaHosts.add(originHost)
    } catch (_err) {
      // Ignore malformed override origin.
    }
  }

  get baseUrl(): string {
    return this.getBaseUrl()
  }

  get apiV1Url(): string {
    return `${this.baseUrl}/v1`
  }

  registerTrustedUrl(rawUrl: string | null | undefined): void {
    if (!rawUrl) return
    try {
      const u = new URL(rawUrl, this.baseUrl)
      if (u.protocol === 'https:' || u.protocol === 'http:') {
        this.allowedMediaHosts.add(u.hostname.toLowerCase())
      }
    } catch {
      // ignore
    }
  }

  isTrustedMediaUrl(rawUrl: string): boolean {
    try {
      const u = new URL(rawUrl)
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
      const host = u.hostname.toLowerCase()
      if (this.allowedMediaHosts.has(host)) return true
      if (host === 'picccai.cn' || host.endsWith('.picccai.cn')) return true
      if (host === 'piccc.ai' || host.endsWith('.piccc.ai')) return true
      try {
        if (host === new URL(this.baseUrl).hostname.toLowerCase()) return true
      } catch (_err) {
        // Ignore invalid baseUrl.
      }
      // Allow local test server origin when PICCC_BASE_URL is overridden
      if (process.env.PICCC_BASE_URL && (host === '127.0.0.1' || host === 'localhost')) {
        return true
      }
      return false
    } catch {
      return false
    }
  }

  private async requestJson<T>(
    method: string,
    path: string,
    options: {
      body?: unknown
      auth?: boolean
      headers?: Record<string, string>
      signal?: AbortSignal
      timeoutMs?: number
    } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Language': 'zh-CN',
      ...(options.headers ?? {}),
    }

    if (options.auth !== false) {
      const key = await this.getApiKey()
      if (!key) {
        throw new PicccApiError(401, 'unauthorized', '尚未授权皮可 AI 账号，请先完成登录授权。')
      }
      headers.Authorization = `Bearer ${key}`
    }

    let bodyStr: string | undefined
    if (options.body !== undefined) {
      bodyStr = JSON.stringify(options.body)
      headers['Content-Type'] = 'application/json'
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 60_000)
    const onAbort = () => controller.abort()
    options.signal?.addEventListener('abort', onAbort, { once: true })

    try {
      const resp = await fetch(`${this.apiV1Url}${path}`, {
        method,
        headers,
        body: bodyStr,
        signal: controller.signal,
      })
      const text = await resp.text()
      let parsed: Record<string, unknown> | null = null
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null
      } catch {
        parsed = null
      }

      if (!resp.ok) {
        const errObj = (typeof parsed?.error === 'object' && parsed.error !== null ? parsed.error : parsed) as Record<string, unknown> | null
        const code = String(errObj?.code ?? `http_${resp.status}`)
        const msg = String(errObj?.message ?? parsed?.message ?? text ?? `HTTP ${resp.status}`)
        throw new PicccApiError(resp.status, code, sanitizePublicText(msg))
      }
      return (parsed ?? {}) as T
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
    }
  }

  async startDeviceAuth(notifyPort?: number): Promise<DeviceAuthStartResponse> {
    return this.requestJson<DeviceAuthStartResponse>('POST', '/device/authorization', {
      auth: false,
      body: {
        clientName: PICCC_CLIENT_NAME,
        clientId: PICCC_CLIENT_ID,
        autoApprove: true,
        publicBaseUrl: this.baseUrl,
        ...(notifyPort && notifyPort >= 1024 && notifyPort <= 65535 ? { notifyPort } : {}),
      },
    })
  }

  async pollDeviceToken(deviceCode: string): Promise<DeviceTokenResponse> {
    return this.requestJson<DeviceTokenResponse>('POST', '/device/token', {
      auth: false,
      body: { deviceCode },
    })
  }

  async getAccountBalance(): Promise<PicccAccountSnapshot> {
    const res = await this.requestJson<PicccAccountSnapshot>('GET', '/account/balance')
    if (res.profile?.avatar_url) this.registerTrustedUrl(res.profile.avatar_url)
    return res
  }

  async listModels(category?: string, forceRefresh = false): Promise<PicccModelContract[]> {
    const now = Date.now()
    if (!forceRefresh && this.modelsCache && now - this.modelsCache.at < 5 * 60_000) {
      const items = this.modelsCache.items
      return category ? items.filter(m => m.category === category) : items
    }
    const res = await this.requestJson<{ data?: PicccModelContract[] }>(
      'GET',
      '/models?expand=parameters,pricing&locale=zh-CN',
    )
    const items = (res.data ?? []).map(m => this.sanitizeModel(m))
    this.modelsCache = { at: now, items }
    for (const m of items) {
      this.schemaCache.set(m.id.toLowerCase(), { at: now, contract: m })
    }
    return category ? items.filter(m => m.category === category) : items
  }

  async getModelSchema(modelCode: string): Promise<PicccModelContract> {
    const key = modelCode.trim().toLowerCase()
    const cached = this.schemaCache.get(key)
    if (cached && Date.now() - cached.at < 5 * 60_000) return cached.contract
    const raw = await this.requestJson<PicccModelContract>(
      'GET',
      `/models/${encodeURIComponent(modelCode)}?locale=zh-CN`,
    )
    const sanitized = this.sanitizeModel(raw)
    this.schemaCache.set(key, { at: Date.now(), contract: sanitized })
    return sanitized
  }

  private sanitizeModel(m: PicccModelContract): PicccModelContract {
    return {
      ...m,
      display_name: sanitizePublicText(m.display_name) || m.id,
      description: sanitizePublicText(m.description),
      badge: sanitizePublicText(m.badge),
      feature_tags: m.feature_tags?.map(t => sanitizePublicText(t)),
    }
  }

  async listAudioVoices(params?: {
    q?: string
    category?: string
    gender?: string
    featured?: boolean
  }): Promise<unknown> {
    const qs = new URLSearchParams()
    if (params?.q) qs.set('q', params.q)
    if (params?.category) qs.set('category', params.category)
    if (params?.gender) qs.set('gender', params.gender)
    if (params?.featured) qs.set('featured', 'true')
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return this.requestJson('GET', `/audio/voices${suffix}`)
  }

  async quote(body: Record<string, unknown>): Promise<QuoteResponse> {
    return this.requestJson<QuoteResponse>('POST', '/quote', { body })
  }

  async uploadFile(
    bytes: Buffer,
    filename: string,
    mimeType: string,
    purpose = 'reference',
    ttlHours = 72,
  ): Promise<UploadedFileDto> {
    const key = await this.getApiKey()
    if (!key) {
      throw new PicccApiError(401, 'unauthorized', '尚未授权皮可 AI 账号，请先完成登录授权。')
    }
    const form = new FormData()
    form.append('purpose', purpose)
    form.append('ttl_hours', String(ttlHours))
    const blob = new Blob([new Uint8Array(bytes)], { type: mimeType || 'application/octet-stream' })
    form.append('file', blob, filename || 'asset.bin')

    const resp = await fetch(`${this.apiV1Url}/files?ttl_hours=${ttlHours}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      body: form,
    })
    const text = await resp.text()
    const parsed = text
      ? (JSON.parse(text) as Partial<UploadedFileDto> & {
        error?: { code?: unknown; message?: unknown }
        code?: unknown
        message?: unknown
      })
      : {}
    if (!resp.ok) {
      const errObj = typeof parsed.error === 'object' && parsed.error !== null ? parsed.error : parsed
      throw new PicccApiError(
        resp.status,
        String(errObj.code ?? `http_${resp.status}`),
        String(errObj.message ?? `Upload failed (${resp.status})`),
      )
    }
    const dto = parsed as UploadedFileDto
    this.registerTrustedUrl(dto.url)
    return dto
  }

  async submitGeneration(
    body: Record<string, unknown>,
    idempotencyKey: string = randomUUID(),
    endpoint: '/generations' | '/images/edits' | '/videos/generations' | '/audio/generations' = '/generations',
  ): Promise<PicccTaskDto> {
    const task = await this.requestJson<PicccTaskDto>('POST', endpoint, {
      body,
      headers: { 'Idempotency-Key': idempotencyKey },
      timeoutMs: 90_000,
    })
    this.registerTaskUrls(task)
    return task
  }

  async listTasks(params?: {
    category?: string
    status?: string
    q?: string
    limit?: number
    offset?: number
  }): Promise<{ data: PicccTaskDto[]; has_more: boolean; total_count: number }> {
    const qs = new URLSearchParams()
    if (params?.category) qs.set('category', params.category)
    if (params?.status) qs.set('status', params.status)
    if (params?.q) qs.set('q', params.q)
    if (params?.limit) qs.set('limit', String(params.limit))
    if (params?.offset) qs.set('offset', String(params.offset))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    const res = await this.requestJson<{ data: PicccTaskDto[]; has_more: boolean; total_count: number }>(
      'GET',
      `/tasks${suffix}`,
    )
    for (const t of res.data ?? []) this.registerTaskUrls(t)
    return res
  }

  async getTask(taskId: string): Promise<PicccTaskDto> {
    const task = await this.requestJson<PicccTaskDto>('GET', `/tasks/${encodeURIComponent(taskId)}`)
    this.registerTaskUrls(task)
    return task
  }

  async cancelTask(taskId: string): Promise<{ id: string; status: string }> {
    return this.requestJson('POST', `/tasks/${encodeURIComponent(taskId)}/cancel`)
  }

  async deleteTask(taskId: string): Promise<{ id: string; deleted: boolean }> {
    return this.requestJson('DELETE', `/tasks/${encodeURIComponent(taskId)}`)
  }

  async retryTask(taskId: string): Promise<PicccTaskDto> {
    const task = await this.requestJson<PicccTaskDto>('POST', `/tasks/${encodeURIComponent(taskId)}/retry`)
    this.registerTaskUrls(task)
    return task
  }

  async exportTaskLayers(
    taskId: string,
    format: 'psd' | 'zip',
  ): Promise<{ bytes: Buffer; contentType: string; filename: string }> {
    const key = await this.getApiKey()
    if (!key) throw new PicccApiError(401, 'unauthorized', '尚未授权皮可 AI。')
    const resp = await fetch(`${this.apiV1Url}/tasks/${encodeURIComponent(taskId)}/export-${format}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    })
    if (!resp.ok) {
      const txt = await resp.text()
      throw new PicccApiError(resp.status, 'export_failed', txt || `Export failed (${resp.status})`)
    }
    const ab = await resp.arrayBuffer()
    const contentType =
      resp.headers.get('content-type') ||
      (format === 'psd' ? 'image/vnd.adobe.photoshop' : 'application/zip')
    return {
      bytes: Buffer.from(ab),
      contentType,
      filename: `${taskId}.${format}`,
    }
  }

  async listAssets(params?: {
    kind?: string
    q?: string
    favorite_only?: boolean
    source?: string
    sort?: string
    limit?: number
    offset?: number
  }): Promise<CloudAssetsListResponse> {
    const qs = new URLSearchParams()
    if (params?.kind && params.kind !== 'all') qs.set('kind', params.kind)
    if (params?.q) qs.set('q', params.q)
    if (params?.favorite_only) qs.set('favorite_only', 'true')
    if (params?.source) qs.set('source', params.source)
    if (params?.sort) qs.set('sort', params.sort)
    if (params?.limit) qs.set('limit', String(params.limit))
    if (params?.offset) qs.set('offset', String(params.offset))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    const res = await this.requestJson<CloudAssetsListResponse>('GET', `/assets${suffix}`)
    for (const item of res.data ?? []) {
      this.registerTrustedUrl(item.url)
      this.registerTrustedUrl(item.thumb_url)
      this.registerTrustedUrl(item.thumb_sm_url)
    }
    return res
  }

  async patchAsset(
    assetId: string,
    patch: { title?: string; is_favorite?: boolean; saved_to_library?: boolean },
  ): Promise<unknown> {
    return this.requestJson('PATCH', `/assets/${encodeURIComponent(assetId)}`, { body: patch })
  }

  async deleteAsset(assetId: string): Promise<unknown> {
    return this.requestJson('DELETE', `/assets/${encodeURIComponent(assetId)}`)
  }

  async waitForTaskViaSse(
    taskId: string,
    onProgress?: (task: PicccTaskDto) => void,
    signal?: AbortSignal,
    maxWaitMs = 300_000,
  ): Promise<PicccTaskDto> {
    const key = await this.getApiKey()
    if (!key) throw new PicccApiError(401, 'unauthorized', '尚未授权皮可 AI。')

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), maxWaitMs)
    const onAbort = () => controller.abort()
    signal?.addEventListener('abort', onAbort, { once: true })

    let lastTask: PicccTaskDto | null = null
    try {
      const resp = await fetch(`${this.apiV1Url}/tasks/${encodeURIComponent(taskId)}/events`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: 'text/event-stream',
          'Accept-Language': 'zh-CN',
        },
        signal: controller.signal,
      })
      if (!resp.ok || !resp.body) {
        return await this.pollTaskFallback(taskId, onProgress, controller.signal)
      }

      const reader = resp.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let idx: number
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, idx)
          buffer = buffer.slice(idx + 2)
          const dataLines = frame
            .split(/\r?\n/)
            .filter(l => l.startsWith('data:'))
            .map(l => l.slice(5).trimStart())
          if (dataLines.length === 0) continue
          try {
            const payload = JSON.parse(dataLines.join('\n')) as PicccTaskDto
            this.registerTaskUrls(payload)
            lastTask = payload
            onProgress?.(payload)
            if (
              payload.status === 'succeeded' ||
              payload.status === 'failed' ||
              payload.status === 'cancelled'
            ) {
              return payload
            }
          } catch {
            // ignore malformed keepalive frame
          }
        }
      }
      if (lastTask && (lastTask.status === 'succeeded' || lastTask.status === 'failed' || lastTask.status === 'cancelled')) {
        return lastTask
      }
      return await this.pollTaskFallback(taskId, onProgress, controller.signal)
    } catch (err) {
      if (signal?.aborted) throw err
      if (lastTask && (lastTask.status === 'succeeded' || lastTask.status === 'failed' || lastTask.status === 'cancelled')) {
        return lastTask
      }
      return await this.pollTaskFallback(taskId, onProgress, controller.signal)
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }

  private async pollTaskFallback(
    taskId: string,
    onProgress?: (task: PicccTaskDto) => void,
    signal?: AbortSignal,
  ): Promise<PicccTaskDto> {
    while (!signal?.aborted) {
      const task = await this.getTask(taskId)
      onProgress?.(task)
      if (task.status === 'succeeded' || task.status === 'failed' || task.status === 'cancelled') {
        return task
      }
      await new Promise(r => setTimeout(r, 2500))
    }
    throw new Error('Task wait aborted.')
  }

  registerTaskUrls(task: PicccTaskDto | null | undefined): void {
    if (!task) return
    for (const u of task.result_urls ?? []) this.registerTrustedUrl(u)
    const out = task.output
    if (!out) return
    for (const img of out.images ?? []) {
      this.registerTrustedUrl(img.url)
      this.registerTrustedUrl(img.thumb_url)
    }
    if (out.composite) this.registerTrustedUrl(out.composite.url)
    for (const l of out.layers ?? []) {
      this.registerTrustedUrl(l.url)
      this.registerTrustedUrl(l.thumb_url)
    }
    for (const s of out.svgs ?? []) {
      this.registerTrustedUrl(s.url)
      this.registerTrustedUrl(s.preview_url)
    }
    for (const v of out.videos ?? []) {
      this.registerTrustedUrl(v.url)
      this.registerTrustedUrl(v.cover_url)
    }
    if (out.last_frame) this.registerTrustedUrl(out.last_frame.url)
    for (const a of out.audios ?? []) this.registerTrustedUrl(a.url)
    for (const sub of out.subtitles ?? []) this.registerTrustedUrl(sub.url)
    if (out.muxed_video) this.registerTrustedUrl(out.muxed_video.url)
    for (const it of out.items ?? []) {
      this.registerTrustedUrl(it.url)
      this.registerTrustedUrl(it.thumb_url)
    }
  }
}
