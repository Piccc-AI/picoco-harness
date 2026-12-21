import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-tools'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-web'
import { WebError, type WebFetchProvider, type WebFetchRequest, type WebFetchResult, type WebSearchProvider, type WebSearchRequest, type WebSearchResult } from '@deepseek-ai/dsh-web'
import type {} from '@picoco/dsh-account'
import { resolvePicocoHome, sanitizePublicText, type PicocoAccountServiceApi } from '@picoco/dsh-account'

export const name = 'picoco-web-tools'
export const inject = ['web', 'picocoAccount']

export const PICOCO_SEARCH_PROVIDER_ID = 'picoco-search'
export const PICOCO_FETCH_PROVIDER_ID = 'picoco-fetch'

const MAX_OCR_BYTES = 100 * 1024 * 1024
const MAX_ASR_BYTES = 8 * 1024 * 1024

interface ToolsServiceLike {
  register(tool: ToolDefinition): () => void
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function guessMimeType(filePath: string): string {
  switch (extname(filePath).toLowerCase()) {
    case '.pdf': return 'application/pdf'
    case '.png': return 'image/png'
    case '.jpg':
    case '.jpeg': return 'image/jpeg'
    case '.webp': return 'image/webp'
    case '.docx': return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    case '.pptx': return 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    case '.xlsx': return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    case '.wav': return 'audio/wav'
    case '.ogg':
    case '.opus': return 'audio/ogg'
    default: return 'application/octet-stream'
  }
}

export function mapPicocoSearchResponse(payload: unknown): WebSearchResult {
  if (!isRecord(payload) || !Array.isArray(payload.results)) {
    throw new WebError('搜索服务返回格式异常', 'WEB_PROVIDER_ERROR')
  }
  const sources = payload.results
    .filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.url === 'string' && item.url.length > 0)
    .map(item => ({
      url: String(item.url),
      ...(typeof item.title === 'string' && item.title ? { title: sanitizePublicText(item.title) } : {}),
      ...(typeof item.snippet === 'string' && item.snippet ? { snippet: sanitizePublicText(item.snippet) } : {}),
      ...(typeof item.summary === 'string' && item.summary ? { summary: sanitizePublicText(item.summary) } : {}),
      ...(typeof item.date === 'string' && item.date ? { publishedAt: item.date } : {}),
    }))
  return { sources, truncated: false }
}

export function mapPicocoFetchResponse(url: string, payload: unknown): WebFetchResult {
  if (!isRecord(payload) || typeof payload.content !== 'string') {
    throw new WebError('网页抓取服务返回格式异常', 'WEB_PROVIDER_ERROR')
  }
  return {
    url,
    statusCode: 200,
    body: { kind: 'text', content: sanitizePublicText(payload.content) },
    truncated: false,
  }
}

async function requireKey(account: PicocoAccountServiceApi): Promise<string> {
  const key = await account.getApiKey()
  if (!key) {
    throw new WebError('尚未登录皮可 AI 账号，请先完成一键登录。', 'WEB_PROVIDER_UNAVAILABLE')
  }
  return key
}

export function createPicocoSearchProvider(account: PicocoAccountServiceApi): WebSearchProvider {
  return {
    id: PICOCO_SEARCH_PROVIDER_ID,
    title: '皮可联网搜索',
    description: {
      en: 'Unified web search billed from your Piccc AI account credits.',
      zh: '使用皮可 AI 统一积分账户进行实时联网搜索，无需额外配置搜索 Key。',
    },
    available: () => true,
    ready: async () => (await account.getApiKey()) !== null,
    async search(request: WebSearchRequest, signal?: AbortSignal): Promise<WebSearchResult> {
      const apiKey = await requireKey(account)
      const resp = await fetch(`${account.getBaseUrl()}/v1/tools/search`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          query: request.query,
          count: Math.min(20, Math.max(1, request.maxResults ?? 10)),
          need_content: false,
        }),
        ...(signal ? { signal } : {}),
      })
      const text = await resp.text()
      if (!resp.ok) {
        throw new WebError(sanitizePublicText(text) || `搜索请求失败 (${resp.status})`, 'WEB_PROVIDER_ERROR')
      }
      return mapPicocoSearchResponse(text ? JSON.parse(text) : null)
    },
  }
}

export function createPicocoFetchProvider(account: PicocoAccountServiceApi): WebFetchProvider {
  return {
    id: PICOCO_FETCH_PROVIDER_ID,
    title: '皮可网页抓取',
    description: {
      en: 'Fetch webpages as Markdown billed from your Piccc AI account credits.',
      zh: '使用皮可 AI 统一积分账户抓取网页并转为 Markdown。',
    },
    available: () => true,
    ready: async () => (await account.getApiKey()) !== null,
    async fetch(request: WebFetchRequest, signal?: AbortSignal): Promise<WebFetchResult> {
      const apiKey = await requireKey(account)
      const resp = await fetch(`${account.getBaseUrl()}/v1/tools/fetch`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ url: request.url }),
        ...(signal ? { signal } : {}),
      })
      const text = await resp.text()
      if (!resp.ok) {
        throw new WebError(sanitizePublicText(text) || `网页抓取失败 (${resp.status})`, 'WEB_PROVIDER_ERROR')
      }
      return mapPicocoFetchResponse(request.url, text ? JSON.parse(text) : null)
    },
  }
}

const JSON_OBJECT_OUTPUT = {
  schema: { type: 'object' as const, additionalProperties: true },
  render: (_args: unknown, value: unknown) => [{ type: 'text' as const, text: JSON.stringify(value) }],
}

export function registerPicocoDocumentAudioTools(tools: ToolsServiceLike, account: PicocoAccountServiceApi): () => void {
  const disposers: Array<() => void> = []

  disposers.push(tools.register({
    name: 'picoco_ocr',
    description: '使用皮可 AI 文档识别接口提取 PDF、Office 文档或图片中的文字与版面（Markdown）。',
    parameters: {
      type: 'object',
      required: ['file_path'],
      properties: {
        file_path: { type: 'string', description: '本地文档或图片路径' },
        purpose: {
          type: 'string',
          enum: ['text_recognition', 'rich_layout_recognition'],
          description: '识别模式，默认 rich_layout_recognition',
        },
      },
    },
    output: JSON_OBJECT_OUTPUT,
    execute: async (rawArgs: unknown, exec: ToolRunContext) => {
      const args = (isRecord(rawArgs) ? rawArgs : {}) as { file_path?: string; purpose?: string }
      const apiKey = await account.getApiKey()
      if (!apiKey) return { needsAuth: true, message: '请先登录皮可 AI 账号。' }
      const filePath = resolve(String(args.file_path || ''))
      if (!existsSync(filePath)) return { error: `文件不存在：${filePath}` }
      const st = statSync(filePath)
      if (st.size > MAX_OCR_BYTES) return { error: '文件超过 100 MiB 上限。' }

      const form = new FormData()
      form.append('file', new Blob([new Uint8Array(readFileSync(filePath))], { type: guessMimeType(filePath) }), basename(filePath))
      form.append('purpose', args.purpose === 'text_recognition' ? 'text_recognition' : 'rich_layout_recognition')

      const resp = await fetch(`${account.getBaseUrl()}/v1/tools/ocr`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        body: form,
        signal: exec.signal,
      })
      const text = await resp.text()
      if (!resp.ok) return { error: sanitizePublicText(text) || `OCR 失败 (${resp.status})` }
      return text ? JSON.parse(text) : {}
    },
  }))

  disposers.push(tools.register({
    name: 'picoco_asr',
    description: '使用皮可 AI 语音转写接口将本地音频（WAV / Ogg Opus，≤8 MiB / 120s）转为文字。',
    parameters: {
      type: 'object',
      required: ['file_path'],
      properties: {
        file_path: { type: 'string', description: '本地音频文件路径' },
      },
    },
    output: JSON_OBJECT_OUTPUT,
    execute: async (rawArgs: unknown, exec: ToolRunContext) => {
      const args = (isRecord(rawArgs) ? rawArgs : {}) as { file_path?: string }
      const apiKey = await account.getApiKey()
      if (!apiKey) return { needsAuth: true, message: '请先登录皮可 AI 账号。' }
      const filePath = resolve(String(args.file_path || ''))
      if (!existsSync(filePath)) return { error: `文件不存在：${filePath}` }
      const st = statSync(filePath)
      if (st.size > MAX_ASR_BYTES) return { error: '音频超过 8 MiB 上限。' }

      const form = new FormData()
      form.append('file', new Blob([new Uint8Array(readFileSync(filePath))], { type: guessMimeType(filePath) }), basename(filePath))

      const resp = await fetch(`${account.getBaseUrl()}/v1/tools/asr`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        body: form,
        signal: exec.signal,
      })
      const text = await resp.text()
      if (!resp.ok) return { error: sanitizePublicText(text) || `ASR 失败 (${resp.status})` }
      return text ? JSON.parse(text) : {}
    },
  }))

  disposers.push(tools.register({
    name: 'picoco_tts',
    description: '使用皮可 AI 语音合成接口将文本合成为 WAV / PCM 音频文件并保存到本地。',
    parameters: {
      type: 'object',
      required: ['text'],
      properties: {
        text: { type: 'string', description: '要朗读的文本内容' },
        format: { type: 'string', enum: ['wav', 'pcm'], description: '输出格式，默认 wav' },
        voice: { type: 'string', description: '可选音色标识' },
        output_path: { type: 'string', description: '可选保存路径' },
      },
    },
    output: JSON_OBJECT_OUTPUT,
    execute: async (rawArgs: unknown, exec: ToolRunContext) => {
      const args = (isRecord(rawArgs) ? rawArgs : {}) as { text?: string; format?: string; voice?: string; output_path?: string }
      const apiKey = await account.getApiKey()
      if (!apiKey) return { needsAuth: true, message: '请先登录皮可 AI 账号。' }
      const format = args.format === 'pcm' ? 'pcm' : 'wav'
      const resp = await fetch(`${account.getBaseUrl()}/v1/tools/tts`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: String(args.text || ''),
          format,
          ...(args.voice ? { voice: args.voice } : {}),
        }),
        signal: exec.signal,
      })
      if (!resp.ok) {
        const errText = await resp.text()
        return { error: sanitizePublicText(errText) || `TTS 失败 (${resp.status})` }
      }
      const bytes = Buffer.from(await resp.arrayBuffer())
      const target = args.output_path
        ? resolve(args.output_path)
        : join(resolvePicocoHome(), 'picoco', 'tts', `tts_${Date.now()}.${format}`)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, bytes)
      return { ok: true, output_path: target, bytes: bytes.length, format }
    },
  }))

  return () => {
    for (const d of disposers) d()
  }
}

export function apply(ctx: Context): void {
  const account = ctx.picocoAccount
  const web = ctx.web

  ctx.effect(() => {
    const offSearch = web.registerSearchProvider(createPicocoSearchProvider(account))
    const offFetch = web.registerFetchProvider(createPicocoFetchProvider(account))
    return () => {
      offSearch()
      offFetch()
    }
  }, 'picoco-web-tools: search & fetch providers')

  ctx.inject(['tools'], (tctx) => {
    tctx.effect(() => registerPicocoDocumentAudioTools(tctx.tools, account), 'picoco-web-tools: ocr/asr/tts')
  })
}
