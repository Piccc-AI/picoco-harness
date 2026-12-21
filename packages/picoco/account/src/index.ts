import { createHash, randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-host-webserver'
import {
  atomicWriteJson,
  PICOCO_CLIENT_ID,
  PICOCO_CLIENT_NAME,
  PICOCO_CREDENTIAL_REF,
  PICOCO_LEGACY_CREDENTIAL_REF,
  readJsonSafe,
  resolveOriginForRegion,
  resolvePicocoAccountDir,
  sanitizePublicText,
  type PicocoAccountBalanceSnapshot,
  type PicocoAccountServiceApi,
  type PicocoAccountState,
  type PicocoBootstrapPayload,
  type PicocoSiteRegion,
} from './shared.ts'

export * from './shared.ts'

export const name = 'picoco-account'
export const inject = ['webServer']

declare module '@deepseek-ai/cordis' {
  interface Context {
    picocoAccount: PicocoAccountServiceApi
  }
  interface Events {
    'picoco/account-updated'(state: PicocoAccountState): void
  }
}

interface CredentialsServiceLike {
  resolve?(ref: ReturnType<typeof credentialRef> | string): Promise<{ value: string; source: string } | string | undefined>
  set?(ref: ReturnType<typeof credentialRef> | string, value: string): Promise<void>
  unset?(ref: ReturnType<typeof credentialRef> | string): Promise<void>
  delete?(ref: ReturnType<typeof credentialRef> | string): Promise<void>
}

interface WebServerServiceLike {
  readonly port?: number
  register(route: {
    kind: 'exact' | 'prefix'
    path: string
    auth?: 'required' | 'anonymous' | 'deny'
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
  }): () => void
}

interface McpManagerLike {
  register?(name: string, entry: {
    transport: 'streamable-http'
    url: string
    headers: Record<string, string>
    toolLoading?: 'eager' | 'on-demand'
  }): () => void
}

interface PendingPkceSession {
  codeVerifier: string
  state: string
  redirectUri: string
  region: PicocoSiteRegion
  baseUrl: string
  createdAt: number
}

interface AccountConfigDisk {
  siteRegion: PicocoSiteRegion
}

interface CredentialDisk {
  apiKey?: string
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string; state: string } {
  const codeVerifier = base64Url(randomBytes(32))
  const codeChallenge = base64Url(createHash('sha256').update(codeVerifier, 'ascii').digest())
  const state = base64Url(randomBytes(16))
  return { codeVerifier, codeChallenge, state }
}

function openUrlInSystemBrowser(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
  } catch {
    return false
  }
  const spec = process.platform === 'darwin'
    ? { cmd: 'open', args: [url] }
    : process.platform === 'win32'
      ? { cmd: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', url] }
      : { cmd: 'xdg-open', args: [url] }
  try {
    const child = spawn(spec.cmd, spec.args, { detached: true, stdio: 'ignore' })
    child.on('error', () => { /* ignore */ })
    child.unref()
    return true
  } catch {
    return false
  }
}

function isLoopbackAddress(addr: string | undefined): boolean {
  if (!addr) return false
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1'
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(payload))
}

function sendHtml(res: ServerResponse, status: number, title: string, message: string): void {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#F8F9FA;color:#111827;display:grid;place-items:center;min-height:100vh;margin:0}
.card{background:#fff;border:1px solid #E5E7EB;border-radius:14px;padding:28px 32px;max-width:420px;text-align:center}
h1{font-size:18px;margin:0 0 8px}p{font-size:14px;color:#4B5563;margin:0;line-height:1.6}</style></head>
<body><div class="card"><h1>${esc(title)}</h1><p>${esc(message)}</p></div></body></html>`
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(html)
}

async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > 1024 * 1024) throw new Error('Payload too large')
    chunks.push(buf)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  return text ? JSON.parse(text) as T : {} as T
}

export class PicocoAccountService implements PicocoAccountServiceApi {
  private readonly accountDir: string
  private readonly configFile: string
  private readonly fallbackCredFile: string
  private readonly listeners = new Set<(state: PicocoAccountState) => void>()
  private readonly getCredentials: () => CredentialsServiceLike | undefined
  private readonly getWebPort: () => number | undefined
  private readonly onEmit: (state: PicocoAccountState) => void
  private readonly onMcpSync: (state: PicocoAccountState, apiKey: string | null) => void

  private siteRegion: PicocoSiteRegion = 'cn'
  private currentState: PicocoAccountState
  private pendingPkce: PendingPkceSession | null = null
  private activeDeviceCode: string | null = null
  private deviceExpiresAtMs = 0
  private devicePollTimer: NodeJS.Timeout | null = null
  private devicePollingInFlight = false
  private balancePollTimer: NodeJS.Timeout | null = null
  private bootstrapCache: { region: PicocoSiteRegion; at: number; data: PicocoBootstrapPayload } | null = null

  constructor(deps: {
    getCredentials: () => CredentialsServiceLike | undefined
    getWebPort: () => number | undefined
    onEmit?: (state: PicocoAccountState) => void
    onMcpSync?: (state: PicocoAccountState, apiKey: string | null) => void
    accountDir?: string
  }) {
    this.getCredentials = deps.getCredentials
    this.getWebPort = deps.getWebPort
    this.onEmit = deps.onEmit ?? (() => {})
    this.onMcpSync = deps.onMcpSync ?? (() => {})
    this.accountDir = deps.accountDir ?? resolvePicocoAccountDir()
    this.configFile = join(this.accountDir, 'account.json')
    this.fallbackCredFile = join(this.accountDir, 'credentials.json')

    const saved = readJsonSafe<Partial<AccountConfigDisk>>(this.configFile, {})
    if (saved.siteRegion === 'global') this.siteRegion = 'global'
    this.currentState = {
      phase: 'unauthenticated',
      authorized: false,
      siteRegion: this.siteRegion,
      baseUrl: this.getBaseUrl(),
      account: null,
    }
  }

  get state(): PicocoAccountState {
    return this.currentState
  }

  getState(): PicocoAccountState {
    return this.currentState
  }

  getSiteRegion(): PicocoSiteRegion {
    return this.siteRegion
  }

  getBaseUrl(): string {
    return resolveOriginForRegion(this.siteRegion)
  }

  isAuthorized(): boolean {
    return this.currentState.authorized
  }

  subscribe(listener: (state: PicocoAccountState) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async getApiKey(): Promise<string | null> {
    const envKey = process.env.PICOCO_API_KEY?.trim() || process.env.PICCC_API_KEY?.trim()
    if (envKey) return envKey

    const svc = this.getCredentials()
    if (svc?.resolve) {
      for (const ref of [PICOCO_CREDENTIAL_REF, PICOCO_LEGACY_CREDENTIAL_REF]) {
        try {
          const hit = await svc.resolve(credentialRef(ref))
          const val = typeof hit === 'string' ? hit : hit?.value
          if (typeof val === 'string' && val.trim()) return val.trim()
        } catch (_err) {
          // Fall through to next reference or local 0600 credentials file.
        }
      }
    }

    const disk = readJsonSafe<CredentialDisk>(this.fallbackCredFile, {})
    return typeof disk.apiKey === 'string' && disk.apiKey.trim() ? disk.apiKey.trim() : null
  }

  private async saveApiKey(apiKey: string): Promise<void> {
    const clean = apiKey.trim()
    if (!clean) throw new Error('API key cannot be empty.')
    const svc = this.getCredentials()
    if (svc?.set) {
      for (const ref of [PICOCO_CREDENTIAL_REF, PICOCO_LEGACY_CREDENTIAL_REF]) {
        try {
          await svc.set(credentialRef(ref), clean)
        } catch (_err) {
          // Fallback file guarantees durability if host credential service rejects custom ref.
        }
      }
    }
    atomicWriteJson(this.fallbackCredFile, { apiKey: clean }, 0o600)
  }

  private async clearApiKey(): Promise<void> {
    const svc = this.getCredentials()
    for (const ref of [PICOCO_CREDENTIAL_REF, PICOCO_LEGACY_CREDENTIAL_REF]) {
      try {
        if (svc?.unset) await svc.unset(credentialRef(ref))
        else if (svc?.delete) await svc.delete(credentialRef(ref))
      } catch (_err) {
        // Ignore credential store errors when clearing local session.
      }
    }
    try {
      if (existsSync(this.fallbackCredFile)) rmSync(this.fallbackCredFile, { force: true })
    } catch {
      // ignore
    }
  }

  async initialize(): Promise<PicocoAccountState> {
    const key = await this.getApiKey()
    if (!key) {
      this.publish({
        phase: 'unauthenticated',
        authorized: false,
        siteRegion: this.siteRegion,
        baseUrl: this.getBaseUrl(),
        account: null,
      }, null)
      return this.currentState
    }
    await this.refreshAccount()
    this.ensureBalanceTimer()
    return this.currentState
  }

  async refreshAccount(): Promise<PicocoAccountState> {
    if (this.currentState.phase === 'pending' && (this.pendingPkce || this.activeDeviceCode)) {
      return this.currentState
    }
    const key = await this.getApiKey()
    if (!key) {
      this.publish({
        phase: 'unauthenticated',
        authorized: false,
        siteRegion: this.siteRegion,
        baseUrl: this.getBaseUrl(),
        account: null,
      }, null)
      return this.currentState
    }
    try {
      const account = await this.fetchAccountBalance(key, this.getBaseUrl())
      this.publish({
        phase: 'authorized',
        authorized: true,
        siteRegion: this.siteRegion,
        baseUrl: this.getBaseUrl(),
        ...(this.currentState.authMode ? { authMode: this.currentState.authMode } : {}),
        account,
      }, key)
      this.ensureBalanceTimer()
    } catch (err) {
      const status = (err as { status?: number })?.status
      if (status === 401) {
        await this.clearApiKey()
        this.stopBalanceTimer()
        this.publish({
          phase: 'unauthenticated',
          authorized: false,
          siteRegion: this.siteRegion,
          baseUrl: this.getBaseUrl(),
          account: null,
          error: '登录授权已失效，请重新一键登录。',
        }, null)
      } else {
        this.publish({
          ...this.currentState,
          error: sanitizePublicText(err instanceof Error ? err.message : String(err)),
        }, key)
      }
    }
    return this.currentState
  }

  async fetchBootstrap(forceRefresh = false): Promise<PicocoBootstrapPayload | null> {
    const now = Date.now()
    if (
      !forceRefresh &&
      this.bootstrapCache &&
      this.bootstrapCache.region === this.siteRegion &&
      now - this.bootstrapCache.at < 10 * 60_000
    ) {
      return this.bootstrapCache.data
    }
    try {
      const locale = this.siteRegion === 'global' ? 'en' : 'zh-CN'
      const resp = await fetch(`${this.getBaseUrl()}/v1/client/bootstrap?locale=${encodeURIComponent(locale)}`, {
        headers: { Accept: 'application/json', 'Accept-Language': locale },
        signal: AbortSignal.timeout(15_000),
      })
      if (!resp.ok) return null
      const data = await resp.json() as PicocoBootstrapPayload
      this.bootstrapCache = { region: this.siteRegion, at: now, data }
      return data
    } catch {
      return this.bootstrapCache?.data ?? null
    }
  }

  async setSiteRegion(region: PicocoSiteRegion): Promise<PicocoAccountState> {
    const next: PicocoSiteRegion = region === 'global' ? 'global' : 'cn'
    if (next === this.siteRegion) return this.currentState
    this.stopDevicePolling()
    this.pendingPkce = null
    this.siteRegion = next
    this.bootstrapCache = null
    atomicWriteJson(this.configFile, { siteRegion: next }, 0o600)
    // Switching CN <-> Global clears the previous site credential to avoid cross-site token leakage.
    await this.clearApiKey()
    this.stopBalanceTimer()
    this.publish({
      phase: 'unauthenticated',
      authorized: false,
      siteRegion: this.siteRegion,
      baseUrl: this.getBaseUrl(),
      account: null,
    }, null)
    return this.currentState
  }

  async startPkceLogin(options: {
    preferDeepLink?: boolean
    openBrowser?: boolean
  } = {}): Promise<PicocoAccountState & { browserLaunched?: boolean }> {
    this.stopDevicePolling()
    const { codeVerifier, codeChallenge, state } = createPkcePair()
    const port = this.getWebPort()
    const canDeepLink = (options.preferDeepLink ?? (process.env.PICOCO_DEEP_LINK_ENABLED === '1'))
    const redirectUri = canDeepLink
      ? 'picoco://auth/callback'
      : `http://127.0.0.1:${port ?? 3080}/picoco/auth/callback`
    const baseUrl = this.getBaseUrl()

    this.pendingPkce = {
      codeVerifier,
      state,
      redirectUri,
      region: this.siteRegion,
      baseUrl,
      createdAt: Date.now(),
    }

    const authorizeUrl = `${baseUrl}/authorize/client?client_id=${encodeURIComponent(PICOCO_CLIENT_ID)}&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256&state=${encodeURIComponent(state)}`
    const browserLaunched = options.openBrowser !== false ? openUrlInSystemBrowser(authorizeUrl) : false

    this.publish({
      phase: 'pending',
      authorized: false,
      siteRegion: this.siteRegion,
      baseUrl,
      authMode: 'pkce',
      verificationUri: authorizeUrl,
      account: null,
    }, null)

    return { ...this.currentState, browserLaunched }
  }

  async handleAuthCallbackUrl(rawUrl: string): Promise<{ ok: boolean; error?: string; state: PicocoAccountState }> {
    let parsed: URL
    try {
      parsed = new URL(rawUrl)
    } catch {
      return { ok: false, error: '无效的授权回调地址。', state: this.currentState }
    }
    const session = this.pendingPkce
    if (!session) {
      return { ok: false, error: '当前没有等待中的登录请求，请重新点击一键登录。', state: this.currentState }
    }
    if (Date.now() - session.createdAt > 10 * 60_000) {
      this.pendingPkce = null
      this.publish({
        phase: 'expired',
        authorized: false,
        siteRegion: this.siteRegion,
        baseUrl: this.getBaseUrl(),
        account: null,
        error: '登录授权已过期，请重新发起。',
      }, null)
      return { ok: false, error: '登录授权已过期，请重新发起。', state: this.currentState }
    }

    const incomingState = parsed.searchParams.get('state') || ''
    if (!incomingState || incomingState !== session.state) {
      return { ok: false, error: '安全校验 state 不匹配，已拒绝本次回调。', state: this.currentState }
    }

    const errParam = parsed.searchParams.get('error')
    if (errParam) {
      this.pendingPkce = null
      const msg = errParam === 'access_denied' ? '您已取消授权。' : `授权失败：${sanitizePublicText(errParam)}`
      this.publish({
        phase: errParam === 'access_denied' ? 'denied' : 'error',
        authorized: false,
        siteRegion: this.siteRegion,
        baseUrl: this.getBaseUrl(),
        account: null,
        error: msg,
      }, null)
      return { ok: false, error: msg, state: this.currentState }
    }

    const code = parsed.searchParams.get('code')?.trim()
    if (!code) {
      return { ok: false, error: '回调缺少授权码 code。', state: this.currentState }
    }

    this.pendingPkce = null
    try {
      const resp = await fetch(`${session.baseUrl}/v1/auth/client/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          code,
          codeVerifier: session.codeVerifier,
          redirectUri: session.redirectUri,
          clientId: PICOCO_CLIENT_ID,
        }),
        signal: AbortSignal.timeout(20_000),
      })
      const text = await resp.text()
      const parsedBody = text ? JSON.parse(text) as {
        api_key?: string
        error?: { message?: string }
      } : {}
      if (!resp.ok || !parsedBody.api_key) {
        throw new Error(sanitizePublicText(parsedBody.error?.message) || `授权交换失败 (${resp.status})`)
      }

      await this.saveApiKey(parsedBody.api_key)
      const account = await this.fetchAccountBalance(parsedBody.api_key, session.baseUrl).catch(() => null)
      this.publish({
        phase: 'authorized',
        authorized: true,
        siteRegion: this.siteRegion,
        baseUrl: session.baseUrl,
        authMode: 'pkce',
        account,
      }, parsedBody.api_key)
      this.ensureBalanceTimer()
      return { ok: true, state: this.currentState }
    } catch (err) {
      const msg = sanitizePublicText(err instanceof Error ? err.message : String(err))
      this.publish({
        phase: 'error',
        authorized: false,
        siteRegion: this.siteRegion,
        baseUrl: this.getBaseUrl(),
        account: null,
        error: msg,
      }, null)
      return { ok: false, error: msg, state: this.currentState }
    }
  }

  async startDeviceLogin(options: { openBrowser?: boolean } = {}): Promise<PicocoAccountState & { browserLaunched?: boolean }> {
    this.stopDevicePolling()
    this.pendingPkce = null
    const baseUrl = this.getBaseUrl()
    const notifyPort = this.getWebPort()

    const resp = await fetch(`${baseUrl}/v1/device/authorization`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        clientName: PICOCO_CLIENT_NAME,
        clientId: PICOCO_CLIENT_ID,
        autoApprove: true,
        publicBaseUrl: baseUrl,
        ...(notifyPort && notifyPort >= 1024 && notifyPort <= 65535 ? { notifyPort } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    })
    const text = await resp.text()
    const data = text ? JSON.parse(text) as {
      deviceCode: string
      userCode: string
      verificationUri: string
      expiresIn?: number
      interval?: number
      error?: { message?: string }
    } : undefined
    if (!resp.ok || !data?.deviceCode || !data?.verificationUri) {
      throw new Error(sanitizePublicText(data?.error?.message) || `发起设备授权失败 (${resp.status})`)
    }

    this.activeDeviceCode = data.deviceCode
    this.deviceExpiresAtMs = Date.now() + Math.max(60, data.expiresIn ?? 600) * 1000
    const browserLaunched = options.openBrowser !== false ? openUrlInSystemBrowser(data.verificationUri) : false

    this.publish({
      phase: 'pending',
      authorized: false,
      siteRegion: this.siteRegion,
      baseUrl,
      authMode: 'device',
      verificationUri: data.verificationUri,
      userCode: data.userCode,
      account: null,
    }, null)

    const intervalMs = Math.max(1500, (data.interval ?? 2) * 1000)
    this.devicePollTimer = setInterval(() => {
      void this.pollDeviceOnce()
    }, intervalMs)
    this.devicePollTimer.unref?.()

    return { ...this.currentState, browserLaunched }
  }

  async triggerImmediateDevicePoll(): Promise<void> {
    if (this.activeDeviceCode && this.currentState.phase === 'pending') {
      await this.pollDeviceOnce()
    }
  }

  private async pollDeviceOnce(): Promise<void> {
    if (!this.activeDeviceCode || this.devicePollingInFlight) return
    if (Date.now() > this.deviceExpiresAtMs) {
      this.stopDevicePolling()
      this.publish({
        phase: 'expired',
        authorized: false,
        siteRegion: this.siteRegion,
        baseUrl: this.getBaseUrl(),
        account: null,
        error: '授权码已过期，请重新发起登录。',
      }, null)
      return
    }

    this.devicePollingInFlight = true
    try {
      const baseUrl = this.getBaseUrl()
      const resp = await fetch(`${baseUrl}/v1/device/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ deviceCode: this.activeDeviceCode }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!resp.ok) return
      const tok = await resp.json() as { status: string; apiKey?: string | null }
      if (tok.status === 'approved' && tok.apiKey) {
        this.stopDevicePolling()
        await this.saveApiKey(tok.apiKey)
        const account = await this.fetchAccountBalance(tok.apiKey, baseUrl).catch(() => null)
        this.publish({
          phase: 'authorized',
          authorized: true,
          siteRegion: this.siteRegion,
          baseUrl,
          authMode: 'device',
          account,
        }, tok.apiKey)
        this.ensureBalanceTimer()
      } else if (tok.status === 'denied') {
        this.stopDevicePolling()
        this.publish({
          phase: 'denied',
          authorized: false,
          siteRegion: this.siteRegion,
          baseUrl,
          account: null,
          error: '您已取消授权。',
        }, null)
      } else if (tok.status === 'expired' || tok.status === 'invalid') {
        this.stopDevicePolling()
        this.publish({
          phase: 'expired',
          authorized: false,
          siteRegion: this.siteRegion,
          baseUrl,
          account: null,
          error: '授权会话已失效，请重新发起登录。',
        }, null)
      }
    } catch {
      // ignore transient network blips while polling
    } finally {
      this.devicePollingInFlight = false
    }
  }

  async setManualApiKey(apiKey: string): Promise<PicocoAccountState> {
    this.stopDevicePolling()
    this.pendingPkce = null
    const clean = apiKey.trim()
    if (!clean) throw new Error('API Key 不能为空。')
    const baseUrl = this.getBaseUrl()
    const account = await this.fetchAccountBalance(clean, baseUrl)
    await this.saveApiKey(clean)
    this.publish({
      phase: 'authorized',
      authorized: true,
      siteRegion: this.siteRegion,
      baseUrl,
      authMode: 'manual',
      account,
    }, clean)
    this.ensureBalanceTimer()
    return this.currentState
  }

  async logout(): Promise<PicocoAccountState> {
    this.stopDevicePolling()
    this.stopBalanceTimer()
    this.pendingPkce = null
    const key = await this.getApiKey()
    if (key) {
      try {
        await fetch(`${this.getBaseUrl()}/v1/auth/client/revoke-self`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(5_000),
        })
      } catch {
        // best-effort remote revocation; always clear local state
      }
    }
    await this.clearApiKey()
    this.publish({
      phase: 'unauthenticated',
      authorized: false,
      siteRegion: this.siteRegion,
      baseUrl: this.getBaseUrl(),
      account: null,
    }, null)
    return this.currentState
  }

  dispose(): void {
    this.stopDevicePolling()
    this.stopBalanceTimer()
    this.listeners.clear()
  }

  private async fetchAccountBalance(apiKey: string, baseUrl: string): Promise<PicocoAccountBalanceSnapshot> {
    const resp = await fetch(`${baseUrl}/v1/account/balance`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        'Accept-Language': this.siteRegion === 'global' ? 'en' : 'zh-CN',
      },
      signal: AbortSignal.timeout(15_000),
    })
    const text = await resp.text()
    const parsed = text ? JSON.parse(text) as PicocoAccountBalanceSnapshot & { error?: { message?: string } } : undefined
    if (!resp.ok || !parsed) {
      const err = new Error(sanitizePublicText(parsed?.error?.message) || `账户信息查询失败 (${resp.status})`) as Error & { status?: number }
      err.status = resp.status
      throw err
    }
    return parsed
  }

  private publish(next: PicocoAccountState, apiKey: string | null): void {
    this.currentState = next
    for (const listener of this.listeners) {
      try { listener(next) } catch { /* ignore */ }
    }
    this.onEmit(next)
    this.onMcpSync(next, apiKey)
  }

  private stopDevicePolling(): void {
    this.activeDeviceCode = null
    if (this.devicePollTimer) {
      clearInterval(this.devicePollTimer)
      this.devicePollTimer = null
    }
  }

  private ensureBalanceTimer(): void {
    if (this.balancePollTimer) return
    this.balancePollTimer = setInterval(() => {
      if (this.currentState.authorized) void this.refreshAccount()
    }, 5 * 60_000)
    this.balancePollTimer.unref?.()
  }

  private stopBalanceTimer(): void {
    if (this.balancePollTimer) {
      clearInterval(this.balancePollTimer)
      this.balancePollTimer = null
    }
  }
}

export function apply(ctx: Context): void {
  const webServer = ctx.webServer as unknown as WebServerServiceLike
  let mcpDispose: (() => void) | undefined
  let lastMcpKey = ''

  const syncMcp = (state: PicocoAccountState, apiKey: string | null): void => {
    const mcp = ctx.get('mcpManager') as McpManagerLike | undefined
    if (!mcp?.register) return
    const signature = state.authorized && apiKey ? `${state.baseUrl}|${apiKey}` : ''
    if (signature === lastMcpKey) return
    lastMcpKey = signature
    if (mcpDispose) {
      try { mcpDispose() } catch { /* ignore */ }
      mcpDispose = undefined
    }
    if (!signature || !apiKey) return
    try {
      mcpDispose = mcp.register('picoco', {
        transport: 'streamable-http',
        url: `${state.baseUrl}/v1/mcp`,
        headers: { Authorization: `Bearer ${apiKey}` },
        toolLoading: 'on-demand',
      })
    } catch {
      // ignore if user already configured a custom server named "picoco"
    }
  }

  const service = new PicocoAccountService({
    getCredentials: () => ctx.get('credentials') as CredentialsServiceLike | undefined,
    getWebPort: () => webServer.port,
    onEmit: (state) => {
      ctx.emit('picoco/account-updated', state)
    },
    onMcpSync: syncMcp,
  })

  ctx.provide('picocoAccount', service)
  void service.initialize()

  ctx.effect(() => {
    const disposers: Array<() => void> = []

    // OAuth loopback callback (fallback when custom protocol picoco:// is unavailable)
    disposers.push(webServer.register({
      kind: 'exact',
      path: '/picoco/auth/callback',
      auth: 'anonymous',
      handler: async (req, res) => {
        if (!isLoopbackAddress(req.socket.remoteAddress)) {
          sendJson(res, 403, { error: 'Forbidden' })
          return
        }
        const url = new URL(req.url || '/', 'http://127.0.0.1')
        const result = await service.handleAuthCallbackUrl(url.toString())
        if (result.ok) {
          sendHtml(res, 200, '登录成功 — Picoco Harness', '已完成皮可 AI 授权，您可以关闭此页面并返回 Picoco Harness 继续使用。')
        } else {
          sendHtml(res, 400, '授权未完成 — Picoco Harness', result.error || '请返回 Picoco Harness 重试。')
        }
      },
    }))

    // Electron main-process deep-link forwarding (loopback-only)
    disposers.push(webServer.register({
      kind: 'exact',
      path: '/picoco/auth/deep-link',
      auth: 'anonymous',
      handler: async (req, res) => {
        if (!isLoopbackAddress(req.socket.remoteAddress) || req.method !== 'POST') {
          sendJson(res, 403, { error: 'Forbidden' })
          return
        }
        const body = await readJsonBody<{ url?: string }>(req)
        if (!body.url || !body.url.startsWith('picoco://')) {
          sendJson(res, 400, { ok: false, error: 'Invalid deep link URL.' })
          return
        }
        const result = await service.handleAuthCallbackUrl(body.url)
        sendJson(res, result.ok ? 200 : 400, { ok: result.ok, error: result.error, state: result.state })
      },
    }))

    // Device Auth loopback wake-up notification
    disposers.push(webServer.register({
      kind: 'exact',
      path: '/picoco/auth/notify',
      auth: 'anonymous',
      handler: async (req, res) => {
        if (!isLoopbackAddress(req.socket.remoteAddress)) {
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
        await service.triggerImmediateDevicePoll()
        sendJson(res, 200, { ok: true })
      },
    }))

    // Account management HTTP API for renderer UI
    disposers.push(webServer.register({
      kind: 'prefix',
      path: '/picoco/api/account',
      handler: async (req, res) => {
        const url = new URL(req.url || '/', 'http://127.0.0.1')
        const path = url.pathname
        const method = (req.method || 'GET').toUpperCase()
        try {
          if (path === '/picoco/api/account/state' && method === 'GET') {
            const st = await service.refreshAccount()
            sendJson(res, 200, st)
            return
          }
          if (path === '/picoco/api/account/refresh' && method === 'POST') {
            sendJson(res, 200, await service.refreshAccount())
            return
          }
          if (path === '/picoco/api/account/bootstrap' && method === 'GET') {
            sendJson(res, 200, await service.fetchBootstrap())
            return
          }
          if (path === '/picoco/api/account/login/pkce' && method === 'POST') {
            const body = await readJsonBody<{ preferDeepLink?: boolean; openBrowser?: boolean }>(req)
            sendJson(res, 200, await service.startPkceLogin(body))
            return
          }
          if (path === '/picoco/api/account/login/device' && method === 'POST') {
            const body = await readJsonBody<{ openBrowser?: boolean }>(req)
            sendJson(res, 200, await service.startDeviceLogin(body))
            return
          }
          if (path === '/picoco/api/account/login/manual' && method === 'POST') {
            const body = await readJsonBody<{ apiKey?: string }>(req)
            sendJson(res, 200, await service.setManualApiKey(body.apiKey || ''))
            return
          }
          if (path === '/picoco/api/account/site' && method === 'POST') {
            const body = await readJsonBody<{ region?: PicocoSiteRegion }>(req)
            sendJson(res, 200, await service.setSiteRegion(body.region === 'global' ? 'global' : 'cn'))
            return
          }
          if (path === '/picoco/api/account/logout' && method === 'POST') {
            sendJson(res, 200, await service.logout())
            return
          }
          sendJson(res, 404, { error: 'Not found' })
        } catch (err) {
          sendJson(res, 400, { error: sanitizePublicText(err instanceof Error ? err.message : String(err)) })
        }
      },
    }))

    return () => {
      if (mcpDispose) {
        try { mcpDispose() } catch { /* ignore */ }
      }
      service.dispose()
      for (const dispose of disposers) dispose()
    }
  }, 'picoco-account: routes')
}
