import { createReadStream, existsSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import {
  cloneDefaultConfig,
  mergePluginConfig,
} from '../shared/config-schema.ts'
import type { PicccPluginConfig } from '../shared/types.ts'
import type { PicccAuthFlowManager } from './auth-flow.ts'
import type { PicccEventsBus } from './events-bus.ts'
import {
  revealInOsFileManager,
  type PicccMediaStore,
} from './media-store.ts'
import { PicccApiError, type PicccClient } from './piccc-client.ts'
import { saveConfigFile } from './storage.ts'
import type { PicccTaskRunner } from './task-runner.ts'

export interface WebServerServiceLike {
  readonly port?: number
  register(route: {
    kind: 'exact' | 'prefix'
    path: string
    auth?: 'required' | 'anonymous' | 'deny'
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
  }): () => void
}

export interface RouteDependencies {
  client: PicccClient
  auth: PicccAuthFlowManager
  media: PicccMediaStore
  runner: PicccTaskRunner
  bus: PicccEventsBus
  getConfig: () => PicccPluginConfig
  setConfig: (next: PicccPluginConfig) => void
  getTrustedHosts: () => string[]
  resolveWorkspaceCwd: (sessionId?: string) => string | undefined
}

const MAX_BODY_BYTES = 32 * 1024 * 1024

function isLoopbackHost(host: string): boolean {
  const h = host.toLowerCase()
  return (
    h === 'localhost' ||
    h.startsWith('localhost:') ||
    h === '127.0.0.1' ||
    h.startsWith('127.0.0.1:') ||
    h === '[::1]' ||
    h.startsWith('[::1]:')
  )
}

function isSameOriginOrTrusted(req: IncomingMessage, trustedHosts: string[]): boolean {
  const origin = req.headers.origin
  const host = req.headers.host
  if (!origin) return true
  try {
    const u = new URL(origin)
    if (host && u.host.toLowerCase() === host.toLowerCase()) return true
    if (isLoopbackHost(u.host)) return true
    if (trustedHosts.some(th => th.toLowerCase() === u.hostname.toLowerCase() || th.toLowerCase() === u.host.toLowerCase())) {
      return true
    }
  } catch {
    return false
  }
  return false
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > MAX_BODY_BYTES) throw new Error('Request payload too large.')
    chunks.push(buf)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) return {} as T
  return JSON.parse(text) as T
}

function parseUrl(req: IncomingMessage): URL {
  return new URL(req.url || '/', 'http://127.0.0.1')
}

export function mountPicccRoutes(
  webServer: WebServerServiceLike,
  deps: RouteDependencies,
): () => void {
  const disposers: Array<() => void> = []

  // 1. Loopback browser wake-up endpoint (never exposes secrets)
  disposers.push(
    webServer.register({
      kind: 'exact',
      path: '/piccc/auth/notify',
      auth: 'anonymous',
      handler: async (req, res) => {
        const addr = req.socket.remoteAddress || ''
        const isLocal = addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1'
        if (!isLocal) {
          sendJson(res, 403, { error: 'Forbidden' })
          return
        }
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
        if (req.method === 'OPTIONS') {
          res.writeHead(204)
          res.end()
          return
        }
        await deps.auth.triggerImmediatePoll()
        sendJson(res, 200, { ok: true })
      },
    }),
  )

  // 2. Main API & SSE & Media Proxy routes
  disposers.push(
    webServer.register({
      kind: 'prefix',
      path: '/piccc',
      handler: async (req, res) => {
        const url = parseUrl(req)
        const path = url.pathname
        const method = (req.method || 'GET').toUpperCase()

        // Capture host port for browser loopback wakeup URL
        const hostHeader = req.headers.host
        if (hostHeader && hostHeader.includes(':')) {
          const p = Number.parseInt(hostHeader.split(':').pop() || '', 10)
          if (Number.isInteger(p) && p >= 1024 && p <= 65535) {
            deps.auth.setNotifyPortResolver(() => p)
          }
        }

        if (!isSameOriginOrTrusted(req, deps.getTrustedHosts())) {
          sendJson(res, 403, { error: 'Untrusted origin' })
          return
        }

        try {
          // --- SSE Events ---
          if (path === '/piccc/api/events' && method === 'GET') {
            res.writeHead(200, {
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-cache, no-transform',
              Connection: 'keep-alive',
            })
            res.write(`event: hello\ndata: ${JSON.stringify({ ok: true })}\n\n`)
            const unsub = deps.bus.subscribe((evt) => {
              if (!res.writableEnded) {
                res.write(`event: ${evt.type}\ndata: ${JSON.stringify(evt.payload)}\n\n`)
              }
            })
            const keepalive = setInterval(() => {
              if (!res.writableEnded) res.write(': keepalive\n\n')
            }, 15_000)
            req.on('close', () => {
              clearInterval(keepalive)
              unsub()
            })
            return
          }

          // --- State ---
          if (path === '/piccc/api/state' && method === 'GET') {
            const sessionId = url.searchParams.get('sessionId') || undefined
            const auth = await deps.auth.refreshStatus()
            sendJson(res, 200, {
              baseUrl: deps.client.baseUrl,
              auth,
              config: deps.getConfig(),
              activeTasks: deps.runner.getActiveTasks(),
              recentLocalMedia: deps.media.listEntries(sessionId).slice(0, 60),
            })
            return
          }

          // --- Auth ---
          if (path === '/piccc/api/auth/start' && method === 'POST') {
            const body = await readJsonBody<{ openBrowser?: boolean }>(req)
            const st = await deps.auth.startBrowserAuth(body.openBrowser !== false)
            sendJson(res, 200, st)
            return
          }
          if (path === '/piccc/api/auth/status' && method === 'GET') {
            sendJson(res, 200, deps.auth.getStatusSnapshot())
            return
          }
          if (path === '/piccc/api/auth/manual' && method === 'POST') {
            const body = await readJsonBody<{ apiKey?: string }>(req)
            if (!body.apiKey?.trim()) {
              sendJson(res, 400, { error: '请输入有效的皮可 API Key。' })
              return
            }
            const st = await deps.auth.setManualApiKey(body.apiKey.trim())
            sendJson(res, 200, st)
            return
          }
          if (path === '/piccc/api/auth/logout' && method === 'POST') {
            sendJson(res, 200, await deps.auth.logout())
            return
          }

          // --- Config ---
          if (path === '/piccc/api/config' && method === 'GET') {
            sendJson(res, 200, deps.getConfig())
            return
          }
          if (path === '/piccc/api/config' && method === 'PATCH') {
            const patch = await readJsonBody(req)
            const next = mergePluginConfig(deps.getConfig(), patch)
            saveConfigFile(next)
            deps.setConfig(next)
            deps.bus.emit({ type: 'config', payload: next })
            sendJson(res, 200, next)
            return
          }
          if (path === '/piccc/api/config/reset' && method === 'POST') {
            const next = cloneDefaultConfig()
            saveConfigFile(next)
            deps.setConfig(next)
            deps.bus.emit({ type: 'config', payload: next })
            sendJson(res, 200, next)
            return
          }

          // --- Models / Voices / Quote ---
          if (path === '/piccc/api/models' && method === 'GET') {
            const cat = url.searchParams.get('category') || undefined
            const refresh = url.searchParams.get('refresh') === '1'
            const models = await deps.client.listModels(cat, refresh)
            sendJson(res, 200, { data: models })
            return
          }
          if (path.startsWith('/piccc/api/models/') && method === 'GET') {
            const code = decodeURIComponent(path.slice('/piccc/api/models/'.length))
            sendJson(res, 200, await deps.client.getModelSchema(code))
            return
          }
          if (path === '/piccc/api/audio/voices' && method === 'GET') {
            const voices = await deps.client.listAudioVoices({
              q: url.searchParams.get('q') || undefined,
              category: url.searchParams.get('category') || undefined,
              gender: url.searchParams.get('gender') || undefined,
              featured: url.searchParams.get('featured') === 'true',
            })
            sendJson(res, 200, voices)
            return
          }
          if (path === '/piccc/api/quote' && method === 'POST') {
            const body = await readJsonBody<Record<string, unknown>>(req)
            sendJson(res, 200, await deps.client.quote(body))
            return
          }

          // --- Upload (Base64 / DataUrl from Studio or Canvas Mask) ---
          if (path === '/piccc/api/upload' && method === 'POST') {
            const body = await readJsonBody<{
              dataUrl?: string
              base64?: string
              filename?: string
              mimeType?: string
              purpose?: string
            }>(req)
            let mime = body.mimeType || 'image/png'
            let b64 = body.base64 || ''
            if (body.dataUrl) {
              const m = /^data:([^;]+);base64,(.+)$/s.exec(body.dataUrl)
              if (!m) {
                sendJson(res, 400, { error: 'Invalid dataUrl' })
                return
              }
              mime = m[1]
              b64 = m[2]
            }
            if (!b64) {
              sendJson(res, 400, { error: 'Missing file payload' })
              return
            }
            const buf = Buffer.from(b64, 'base64')
            const uploaded = await deps.media.uploadLocalBuffer(
              buf,
              body.filename || 'upload.png',
              mime,
              body.purpose || 'reference',
            )
            sendJson(res, 200, uploaded)
            return
          }

          // --- Generate (Studio / Quick actions) ---
          if (path === '/piccc/api/generate' && method === 'POST') {
            const body = await readJsonBody<{
              category?: 'image' | 'edit' | 'video' | 'audio' | 'tool'
              toolKind?: 'matting' | 'upscale' | 'eraser' | 'layers' | 'svg'
              model?: string
              prompt?: string
              params?: Record<string, unknown>
              references?: string[]
              firstFrame?: string
              lastFrame?: string
              mask?: string
              sessionId?: string
              saveTo?: string
              parentAssetId?: string
              wait?: boolean
            }>(req)
            const category = body.category || 'image'
            const cwd = deps.resolveWorkspaceCwd(body.sessionId)
            const result = await deps.runner.submitAndTrack({
              category,
              toolKind: body.toolKind,
              model: body.model,
              prompt: body.prompt,
              params: body.params,
              references: body.references,
              firstFrame: body.firstFrame,
              lastFrame: body.lastFrame,
              mask: body.mask,
              sessionId: body.sessionId,
              cwd,
              saveTo: body.saveTo,
              parentAssetId: body.parentAssetId,
              waitForCompletion: body.wait === true,
            })
            sendJson(res, 200, result)
            return
          }

          // --- Tasks ---
          if (path === '/piccc/api/tasks' && method === 'GET') {
            const resList = await deps.client.listTasks({
              category: url.searchParams.get('category') || undefined,
              status: url.searchParams.get('status') || undefined,
              q: url.searchParams.get('q') || undefined,
              limit: Number(url.searchParams.get('limit') || 30),
              offset: Number(url.searchParams.get('offset') || 0),
            })
            sendJson(res, 200, resList)
            return
          }
          if (path.startsWith('/piccc/api/tasks/')) {
            const rest = path.slice('/piccc/api/tasks/'.length)
            const parts = rest.split('/').map(decodeURIComponent)
            const taskId = parts[0]
            const action = parts[1]
            const sub = parts[2]
            if (!taskId) {
              sendJson(res, 404, { error: 'Not found' })
              return
            }
            if (!action && method === 'GET') {
              sendJson(res, 200, await deps.client.getTask(taskId))
              return
            }
            if (!action && method === 'DELETE') {
              sendJson(res, 200, await deps.client.deleteTask(taskId))
              return
            }
            if (action === 'cancel' && method === 'POST') {
              sendJson(res, 200, await deps.runner.cancelTask(taskId))
              return
            }
            if (action === 'retry' && method === 'POST') {
              const task = await deps.client.retryTask(taskId)
              void deps.runner.watchBackgroundTask(task.id, {
                cwd: deps.resolveWorkspaceCwd(undefined),
              })
              sendJson(res, 200, task)
              return
            }
            if (action === 'export' && (sub === 'psd' || sub === 'zip') && method === 'GET') {
              const exported = await deps.client.exportTaskLayers(taskId, sub)
              res.writeHead(200, {
                'Content-Type': exported.contentType,
                'Content-Disposition': `attachment; filename="${exported.filename}"`,
                'Content-Length': String(exported.bytes.byteLength),
              })
              res.end(exported.bytes)
              return
            }
          }

          // --- Assets & Local Media ---
          if (path === '/piccc/api/assets' && method === 'GET') {
            const scope = url.searchParams.get('scope') || 'cloud'
            if (scope === 'local') {
              const sessionId = url.searchParams.get('sessionId') || undefined
              const items = deps.media.listEntries(sessionId)
              sendJson(res, 200, { data: items, has_more: false })
              return
            }
            const cloud = await deps.client.listAssets({
              kind: url.searchParams.get('kind') || undefined,
              q: url.searchParams.get('q') || undefined,
              favorite_only: url.searchParams.get('favorite_only') === 'true',
              source: url.searchParams.get('source') || undefined,
              sort: url.searchParams.get('sort') || undefined,
              limit: Number(url.searchParams.get('limit') || 60),
              offset: Number(url.searchParams.get('offset') || 0),
            })
            sendJson(res, 200, cloud)
            return
          }
          if (path === '/piccc/api/session-media' && method === 'GET') {
            const sessionId = url.searchParams.get('sessionId') || undefined
            sendJson(res, 200, { items: deps.media.listEntries(sessionId) })
            return
          }
          if (path === '/piccc/api/assets/save-workspace' && method === 'POST') {
            const body = await readJsonBody<{ id: string; sessionId?: string; targetPath?: string }>(req)
            const cwd = deps.resolveWorkspaceCwd(body.sessionId) || process.cwd()
            const savedPath = deps.media.saveEntryToWorkspace(body.id, cwd, body.targetPath)
            sendJson(res, 200, { ok: true, workspacePath: savedPath })
            return
          }
          if (path === '/piccc/api/assets/reveal' && method === 'POST') {
            const body = await readJsonBody<{ id?: string; path?: string }>(req)
            const target = body.path || deps.media.getEntryByIdOrAssetId(body.id || '')?.workspacePath || deps.media.getEntryByIdOrAssetId(body.id || '')?.localPath
            if (!target) {
              sendJson(res, 404, { error: '找不到本地文件。' })
              return
            }
            revealInOsFileManager(target)
            sendJson(res, 200, { ok: true })
            return
          }
          if (path === '/piccc/api/assets/stitch-790' && method === 'POST') {
            const body = await readJsonBody<{ inputs: string[]; outputName?: string; sessionId?: string }>(req)
            const cwd = deps.resolveWorkspaceCwd(body.sessionId)
            const outName = body.outputName || `detail-790px-${Date.now()}.png`
            const target = cwd ? `${deps.getConfig().workspaceDir}/${outName}` : outName
            const stitched = await deps.media.stitchLongImage790(body.inputs || [], target, {
              cwd,
              sessionId: body.sessionId,
            })
            sendJson(res, 200, stitched)
            return
          }
          if (path.startsWith('/piccc/api/assets/')) {
            const assetId = decodeURIComponent(path.slice('/piccc/api/assets/'.length))
            if (method === 'PATCH') {
              const patch = await readJsonBody<{ title?: string; is_favorite?: boolean; saved_to_library?: boolean }>(req)
              sendJson(res, 200, await deps.client.patchAsset(assetId, patch))
              return
            }
            if (method === 'DELETE') {
              sendJson(res, 200, await deps.client.deleteAsset(assetId))
              return
            }
          }

          // --- Local & Remote Range Media Streaming ---
          if (path.startsWith('/piccc/media/local/') && method === 'GET') {
            const localId = decodeURIComponent(path.slice('/piccc/media/local/'.length))
            const entry = deps.media.getEntryByIdOrAssetId(localId)
            if (!entry || !existsSync(entry.localPath)) {
              sendJson(res, 404, { error: 'Media not found' })
              return
            }
            streamLocalFile(req, res, entry.localPath, entry.mimeType)
            return
          }

          if (path === '/piccc/media/proxy' && method === 'GET') {
            const targetUrl = url.searchParams.get('url')
            if (!targetUrl || !deps.client.isTrustedMediaUrl(targetUrl)) {
              sendJson(res, 403, { error: 'Media URL not in allowlist' })
              return
            }
            const headers: Record<string, string> = {}
            if (req.headers.range) headers.Range = String(req.headers.range)
            const upstream = await fetch(targetUrl, { headers })
            const respHeaders: Record<string, string> = {
              'Cache-Control': 'private, max-age=3600',
            }
            for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
              const v = upstream.headers.get(h)
              if (v) respHeaders[h] = v
            }
            res.writeHead(upstream.status, respHeaders)
            if (upstream.body) {
              Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res)
            } else {
              res.end()
            }
            return
          }

          sendJson(res, 404, { error: 'Route not found' })
        } catch (err) {
          if (err instanceof PicccApiError) {
            sendJson(res, err.status, { error: err.message, code: err.code })
            return
          }
          sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) })
        }
      },
    }),
  )

  return () => {
    for (const d of disposers.reverse()) d()
  }
}

function streamLocalFile(
  req: IncomingMessage,
  res: ServerResponse,
  filePath: string,
  mimeType: string,
): void {
  const stat = statSync(filePath)
  const total = stat.size
  const range = req.headers.range
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range)
    if (m) {
      const start = m[1] ? Number.parseInt(m[1], 10) : 0
      const end = m[2] ? Math.min(total - 1, Number.parseInt(m[2], 10)) : total - 1
      if (start <= end && start < total) {
        res.writeHead(206, {
          'Content-Type': mimeType || 'application/octet-stream',
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(end - start + 1),
          'Cache-Control': 'private, max-age=3600',
        })
        createReadStream(filePath, { start, end }).pipe(res)
        return
      }
    }
  }
  res.writeHead(200, {
    'Content-Type': mimeType || 'application/octet-stream',
    'Content-Length': String(total),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=3600',
  })
  createReadStream(filePath).pipe(res)
}
