import { useSyncExternalStore } from 'react'
import { cloneDefaultConfig } from '../shared/config-schema.ts'
import type {
  LocalMediaEntry,
  PicccAuthStatusPayload,
  PicccHostStatePayload,
  PicccModelContract,
  PicccPluginConfig,
  PicccTaskDto,
} from '../shared/types.ts'

export interface LightboxPayload {
  title?: string
  url: string
  compareUrl?: string
  kind: 'image' | 'video' | 'audio' | 'svg'
  taskId?: string
  assetId?: string
  localId?: string
  prompt?: string
  model?: string
  layers?: Array<{ asset_id: string; url: string; label?: string }>
}

export interface MaskEditorTarget {
  imageUrl: string
  assetId?: string
  localId?: string
  mode: 'edit' | 'eraser'
  sessionId?: string
}

interface ClientStoreSnapshot {
  loaded: boolean
  baseUrl: string
  auth: PicccAuthStatusPayload
  config: PicccPluginConfig
  activeTasks: PicccTaskDto[]
  taskUpdates: Record<string, PicccTaskDto>
  recentLocalMedia: LocalMediaEntry[]
  models: PicccModelContract[]
  studioTab: 'studio' | 'library' | 'tasks'
  settingsOpen: boolean
  lightbox: LightboxPayload | null
  maskTarget: MaskEditorTarget | null
  toast: string | null
}

let snapshot: ClientStoreSnapshot = {
  loaded: false,
  baseUrl: 'https://picccai.cn',
  auth: { phase: 'unauthenticated', authorized: false, account: null },
  config: cloneDefaultConfig(),
  activeTasks: [],
  taskUpdates: {},
  recentLocalMedia: [],
  models: [],
  studioTab: 'studio',
  settingsOpen: false,
  lightbox: null,
  maskTarget: null,
  toast: null,
}

const listeners = new Set<() => void>()
let toastTimer: number | null = null
let sseStarted = false
let sendToChatCallback: ((text: string) => boolean) | null = null
let openStudioCallback: (() => void) | null = null

function notify(): void {
  for (const l of listeners) l()
}

export function setSendToChatHandler(fn: ((text: string) => boolean) | null): void {
  sendToChatCallback = fn
}

export function setOpenStudioHandler(fn: (() => void) | null): void {
  openStudioCallback = fn
}

export function openPicccStudio(tab?: 'studio' | 'library' | 'tasks'): void {
  if (tab) {
    snapshot = { ...snapshot, studioTab: tab }
    notify()
  }
  openStudioCallback?.()
}

export function sendMediaToChatDraft(refText: string): boolean {
  if (!sendToChatCallback) return false
  const ok = sendToChatCallback(refText)
  if (ok) showToast('已附加到对话输入框')
  return ok
}

export function showToast(msg: string): void {
  snapshot = { ...snapshot, toast: msg }
  notify()
  if (toastTimer !== null) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    snapshot = { ...snapshot, toast: null }
    notify()
  }, 3200)
}

export function setStudioTab(tab: 'studio' | 'library' | 'tasks'): void {
  snapshot = { ...snapshot, studioTab: tab }
  notify()
}

export function setSettingsOpen(open: boolean): void {
  snapshot = { ...snapshot, settingsOpen: open }
  notify()
}

export function openLightbox(item: LightboxPayload | null): void {
  snapshot = { ...snapshot, lightbox: item }
  notify()
}

export function openMaskEditor(target: MaskEditorTarget | null): void {
  snapshot = { ...snapshot, maskTarget: target }
  notify()
}

export function usePicccStore(): ClientStoreSnapshot {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => snapshot,
  )
}

export function toMediaUrl(rawUrl: string | undefined | null): string {
  if (!rawUrl) return ''
  if (rawUrl.startsWith('/piccc/')) return rawUrl
  if (/^https?:\/\//i.test(rawUrl)) {
    return `/piccc/media/proxy?url=${encodeURIComponent(rawUrl)}`
  }
  return rawUrl
}

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
  const text = await resp.text()
  const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  if (!resp.ok) {
    throw new Error(String(parsed.error || `HTTP ${resp.status}`))
  }
  return parsed as T
}

export async function refreshPicccState(sessionId?: string): Promise<PicccHostStatePayload> {
  const qs = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : ''
  const data = await reqJson<PicccHostStatePayload>(`/piccc/api/state${qs}`)
  snapshot = {
    ...snapshot,
    loaded: true,
    baseUrl: data.baseUrl,
    auth: data.auth,
    config: data.config,
    activeTasks: data.activeTasks,
    recentLocalMedia: data.recentLocalMedia,
  }
  notify()
  if (data.auth.authorized && snapshot.models.length === 0) {
    void loadModels()
  }
  return data
}

export async function loadModels(force = false): Promise<PicccModelContract[]> {
  try {
    const res = await reqJson<{ data: PicccModelContract[] }>(
      `/piccc/api/models${force ? '?refresh=1' : ''}`,
    )
    snapshot = { ...snapshot, models: res.data ?? [] }
    notify()
    return snapshot.models
  } catch {
    return snapshot.models
  }
}

export async function startBrowserAuth(): Promise<PicccAuthStatusPayload> {
  const st = await reqJson<PicccAuthStatusPayload & { browserLaunched?: boolean }>(
    '/piccc/api/auth/start',
    { method: 'POST', body: JSON.stringify({ openBrowser: true }) },
  )
  if (!st.browserLaunched && st.verificationUri) {
    window.open(st.verificationUri, '_blank', 'noopener')
  }
  snapshot = { ...snapshot, auth: st }
  notify()
  return st
}

export async function submitManualKey(apiKey: string): Promise<PicccAuthStatusPayload> {
  const st = await reqJson<PicccAuthStatusPayload>('/piccc/api/auth/manual', {
    method: 'POST',
    body: JSON.stringify({ apiKey }),
  })
  snapshot = { ...snapshot, auth: st }
  notify()
  void loadModels(true)
  return st
}

export async function logoutPiccc(): Promise<void> {
  const st = await reqJson<PicccAuthStatusPayload>('/piccc/api/auth/logout', { method: 'POST', body: '{}' })
  snapshot = { ...snapshot, auth: st, models: [] }
  notify()
}

export async function updatePicccConfig(patch: Partial<PicccPluginConfig>): Promise<PicccPluginConfig> {
  const cfg = await reqJson<PicccPluginConfig>('/piccc/api/config', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
  snapshot = { ...snapshot, config: cfg }
  notify()
  return cfg
}

export async function resetPicccConfig(): Promise<PicccPluginConfig> {
  const cfg = await reqJson<PicccPluginConfig>('/piccc/api/config/reset', {
    method: 'POST',
    body: '{}',
  })
  snapshot = { ...snapshot, config: cfg }
  notify()
  return cfg
}

export async function quotePiccc(payload: Record<string, unknown>): Promise<{ estimated_credits: number; discount_rate: number }> {
  return reqJson('/piccc/api/quote', { method: 'POST', body: JSON.stringify(payload) })
}

export async function uploadPicccDataUrl(dataUrl: string, filename = 'upload.png', purpose = 'reference'): Promise<{ fileId: string; url: string }> {
  return reqJson('/piccc/api/upload', {
    method: 'POST',
    body: JSON.stringify({ dataUrl, filename, purpose }),
  })
}

export async function submitPicccGenerate(
  payload: Record<string, unknown>,
): Promise<{ task: PicccTaskDto; localFiles: LocalMediaEntry[]; warnings: string[] }> {
  return reqJson('/piccc/api/generate', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function fetchTasks(params?: { category?: string; status?: string; q?: string }): Promise<PicccTaskDto[]> {
  const qs = new URLSearchParams()
  if (params?.category) qs.set('category', params.category)
  if (params?.status) qs.set('status', params.status)
  if (params?.q) qs.set('q', params.q)
  const res = await reqJson<{ data: PicccTaskDto[] }>(`/piccc/api/tasks?${qs.toString()}`)
  return res.data ?? []
}

export async function cancelTask(id: string): Promise<void> {
  await reqJson(`/piccc/api/tasks/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: '{}' })
}

export async function retryTask(id: string): Promise<PicccTaskDto> {
  return reqJson(`/piccc/api/tasks/${encodeURIComponent(id)}/retry`, { method: 'POST', body: '{}' })
}

export async function deleteTask(id: string): Promise<void> {
  await reqJson(`/piccc/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function fetchCloudAssets(
  params?: { kind?: string; q?: string; favoriteOnly?: boolean; sort?: string },
): Promise<Record<string, unknown>> {
  const qs = new URLSearchParams()
  if (params?.kind && params.kind !== 'all') qs.set('kind', params.kind)
  if (params?.q) qs.set('q', params.q)
  if (params?.favoriteOnly) qs.set('favorite_only', 'true')
  if (params?.sort) qs.set('sort', params.sort)
  return reqJson(`/piccc/api/assets?${qs.toString()}`)
}

export async function patchCloudAsset(id: string, patch: { title?: string; is_favorite?: boolean }): Promise<void> {
  await reqJson(`/piccc/api/assets/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
}

export async function deleteCloudAsset(id: string): Promise<void> {
  await reqJson(`/piccc/api/assets/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function saveLocalToWorkspace(id: string, sessionId?: string): Promise<string> {
  const res = await reqJson<{ workspacePath: string }>('/piccc/api/assets/save-workspace', {
    method: 'POST',
    body: JSON.stringify({ id, sessionId }),
  })
  showToast(`已保存到：${res.workspacePath}`)
  return res.workspacePath
}

export async function stitchLongImage790(
  inputs: string[],
  sessionId?: string,
): Promise<{ outputPath: string; width: number; height: number; panelCount: number }> {
  const res = await reqJson<{ outputPath: string; width: number; height: number; panelCount: number }>(
    '/piccc/api/assets/stitch-790',
    { method: 'POST', body: JSON.stringify({ inputs, sessionId }) },
  )
  showToast(`790px 长图已导出（${res.panelCount} 屏，${res.width}×${res.height}）`)
  return res
}

export function startPicccEventsStream(): () => void {
  if (sseStarted) return () => {}
  sseStarted = true
  const es = new EventSource('/piccc/api/events')

  es.addEventListener('auth', (e) => {
    try {
      const auth = JSON.parse((e as MessageEvent).data) as PicccAuthStatusPayload
      const wasAuthorized = snapshot.auth.authorized
      snapshot = { ...snapshot, auth }
      notify()
      if (auth.authorized && !wasAuthorized) {
        showToast('皮可 AI 授权成功')
        void loadModels(true)
      }
    } catch {
      // ignore
    }
  })

  es.addEventListener('config', (e) => {
    try {
      const config = JSON.parse((e as MessageEvent).data) as PicccPluginConfig
      snapshot = { ...snapshot, config }
      notify()
    } catch {
      // ignore
    }
  })

  es.addEventListener('task', (e) => {
    try {
      const task = JSON.parse((e as MessageEvent).data) as PicccTaskDto
      const active = snapshot.activeTasks.filter(t => t.id !== task.id)
      if (task.status === 'queued' || task.status === 'running') {
        active.unshift(task)
      }
      snapshot = {
        ...snapshot,
        activeTasks: active,
        taskUpdates: { ...snapshot.taskUpdates, [task.id]: task },
      }
      notify()
    } catch {
      // ignore
    }
  })

  es.addEventListener('media', (e) => {
    try {
      const payload = JSON.parse((e as MessageEvent).data) as { entries?: LocalMediaEntry[] }
      if (Array.isArray(payload.entries) && payload.entries.length > 0) {
        const merged = [...payload.entries, ...snapshot.recentLocalMedia]
        const dedup = new Map<string, LocalMediaEntry>()
        for (const item of merged) {
          if (!dedup.has(item.id)) dedup.set(item.id, item)
        }
        snapshot = { ...snapshot, recentLocalMedia: Array.from(dedup.values()).slice(0, 80) }
        notify()
      }
    } catch {
      // ignore
    }
  })

  return () => {
    sseStarted = false
    es.close()
  }
}
