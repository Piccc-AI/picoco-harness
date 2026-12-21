import { spawn } from 'node:child_process'
import type { PicocoAccountServiceApi, PicocoAccountState } from '@picoco/dsh-account'
import type { PicccAuthStatusPayload } from '../shared/types.ts'
import type { PicccCredentialStore } from './credentials.ts'
import type { PicccEventsBus } from './events-bus.ts'
import type { PicccClient } from './piccc-client.ts'

export function openUrlInSystemBrowser(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
  } catch {
    return false
  }

  const platform = process.platform
  const spec =
    platform === 'darwin'
      ? { cmd: 'open', args: [url] }
      : platform === 'win32'
        ? { cmd: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', url] }
        : { cmd: 'xdg-open', args: [url] }

  try {
    const child = spawn(spec.cmd, spec.args, { detached: true, stdio: 'ignore' })
    child.on('error', () => {
      // ignore opener errors; verificationUri is also returned to frontend
    })
    child.unref()
    return true
  } catch {
    return false
  }
}

function mapAccountStateToStatus(state: PicocoAccountState): PicccAuthStatusPayload {
  return {
    phase: state.phase,
    authorized: state.authorized,
    verificationUri: state.verificationUri,
    userCode: state.userCode,
    account: state.account,
    error: state.error,
  }
}

export class PicccAuthFlowManager {
  private readonly client: PicccClient
  private readonly creds: PicccCredentialStore
  private readonly bus: PicccEventsBus
  private readonly accountService?: PicocoAccountServiceApi
  private notifyPortResolver: () => number | undefined = () => undefined
  private accountUnsub: (() => void) | null = null

  private currentStatus: PicccAuthStatusPayload = {
    phase: 'unauthenticated',
    authorized: false,
    account: null,
  }
  private activeDeviceCode: string | null = null
  private pollTimer: NodeJS.Timeout | null = null
  private pollingInFlight = false
  private expiresAtMs = 0

  constructor(
    client: PicccClient,
    creds: PicccCredentialStore,
    bus: PicccEventsBus,
    accountService?: PicocoAccountServiceApi,
  ) {
    this.client = client
    this.creds = creds
    this.bus = bus
    this.accountService = accountService
    if (this.accountService) {
      this.currentStatus = mapAccountStateToStatus(this.accountService.getState())
      this.accountUnsub = this.accountService.subscribe((next) => {
        this.updateStatus(mapAccountStateToStatus(next))
      })
    }
  }

  setNotifyPortResolver(fn: () => number | undefined): void {
    this.notifyPortResolver = fn
  }

  async initialize(): Promise<PicccAuthStatusPayload> {
    if (this.accountService) {
      const next = await this.accountService.initialize()
      this.updateStatus(mapAccountStateToStatus(next))
      return this.currentStatus
    }
    const key = await this.creds.getApiKey()
    if (!key) {
      this.updateStatus({ phase: 'unauthenticated', authorized: false, account: null })
      return this.currentStatus
    }
    try {
      const account = await this.client.getAccountBalance()
      this.updateStatus({ phase: 'authorized', authorized: true, account })
    } catch (err) {
      this.updateStatus({
        phase: 'unauthenticated',
        authorized: false,
        account: null,
        error: err instanceof Error ? err.message : String(err),
      })
    }
    return this.currentStatus
  }

  async refreshStatus(): Promise<PicccAuthStatusPayload> {
    if (this.accountService) {
      const next = await this.accountService.refreshAccount()
      this.updateStatus(mapAccountStateToStatus(next))
      return this.currentStatus
    }
    if (this.currentStatus.phase === 'pending' && this.activeDeviceCode) {
      return this.currentStatus
    }
    const key = await this.creds.getApiKey()
    if (!key) {
      this.updateStatus({ phase: 'unauthenticated', authorized: false, account: null })
      return this.currentStatus
    }
    try {
      const account = await this.client.getAccountBalance()
      this.updateStatus({ phase: 'authorized', authorized: true, account })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const is401 = (err as { status?: number })?.status === 401
      if (is401) {
        await this.creds.clearApiKey()
        this.updateStatus({ phase: 'unauthenticated', authorized: false, account: null, error: '授权已失效，请重新登录。' })
      } else {
        this.updateStatus({ ...this.currentStatus, error: msg })
      }
    }
    return this.currentStatus
  }

  getStatusSnapshot(): PicccAuthStatusPayload {
    if (this.accountService) {
      return mapAccountStateToStatus(this.accountService.getState())
    }
    return this.currentStatus
  }

  async startBrowserAuth(openBrowser = true): Promise<PicccAuthStatusPayload & { browserLaunched?: boolean }> {
    if (this.accountService) {
      const res = await this.accountService.startPkceLogin({ openBrowser })
      const mapped = mapAccountStateToStatus(res)
      this.updateStatus(mapped)
      return { ...mapped, browserLaunched: res.browserLaunched }
    }
    this.stopPolling()
    const notifyPort = this.notifyPortResolver()
    const started = await this.client.startDeviceAuth(notifyPort)
    this.activeDeviceCode = started.deviceCode
    this.expiresAtMs = Date.now() + Math.max(60, started.expiresIn) * 1000

    let browserLaunched = false
    if (openBrowser) {
      browserLaunched = openUrlInSystemBrowser(started.verificationUri)
    }

    this.updateStatus({
      phase: 'pending',
      authorized: false,
      verificationUri: started.verificationUri,
      userCode: started.userCode,
      account: null,
    })

    const intervalMs = Math.max(1500, (started.interval || 2) * 1000)
    this.pollTimer = setInterval(() => {
      void this.pollOnce()
    }, intervalMs)

    return { ...this.currentStatus, browserLaunched }
  }

  async triggerImmediatePoll(): Promise<void> {
    if (this.accountService) {
      const maybeTrigger = this.accountService as PicocoAccountServiceApi & { triggerImmediateDevicePoll?: () => Promise<void> }
      if (maybeTrigger.triggerImmediateDevicePoll) {
        await maybeTrigger.triggerImmediateDevicePoll()
      }
      return
    }
    if (this.activeDeviceCode && this.currentStatus.phase === 'pending') {
      await this.pollOnce()
    }
  }

  private async pollOnce(): Promise<void> {
    if (!this.activeDeviceCode || this.pollingInFlight) return
    if (Date.now() > this.expiresAtMs) {
      this.stopPolling()
      this.activeDeviceCode = null
      this.updateStatus({
        phase: 'expired',
        authorized: false,
        error: '授权码已过期，请重新点击授权。',
      })
      return
    }

    this.pollingInFlight = true
    try {
      const tok = await this.client.pollDeviceToken(this.activeDeviceCode)
      if (tok.status === 'approved' && tok.apiKey) {
        this.stopPolling()
        this.activeDeviceCode = null
        await this.creds.setApiKey(tok.apiKey)
        const account = await this.client.getAccountBalance().catch(() => null)
        await this.client.listModels(undefined, true).catch(() => [])
        this.updateStatus({
          phase: 'authorized',
          authorized: true,
          account,
        })
      } else if (tok.status === 'denied') {
        this.stopPolling()
        this.activeDeviceCode = null
        this.updateStatus({
          phase: 'denied',
          authorized: false,
          error: '您已取消授权。',
        })
      } else if (tok.status === 'expired' || tok.status === 'invalid') {
        this.stopPolling()
        this.activeDeviceCode = null
        this.updateStatus({
          phase: 'expired',
          authorized: false,
          error: '授权会话已失效，请重新发起授权。',
        })
      }
    } catch {
      // Keep polling silently on transient network blip
    } finally {
      this.pollingInFlight = false
    }
  }

  async setManualApiKey(apiKey: string): Promise<PicccAuthStatusPayload> {
    if (this.accountService) {
      const next = await this.accountService.setManualApiKey(apiKey)
      const mapped = mapAccountStateToStatus(next)
      this.updateStatus(mapped)
      return mapped
    }
    this.stopPolling()
    this.activeDeviceCode = null
    await this.creds.setApiKey(apiKey)
    try {
      const account = await this.client.getAccountBalance()
      await this.client.listModels(undefined, true).catch(() => [])
      this.updateStatus({ phase: 'authorized', authorized: true, account })
      return this.currentStatus
    } catch (err) {
      await this.creds.clearApiKey()
      const msg = err instanceof Error ? err.message : String(err)
      this.updateStatus({
        phase: 'error',
        authorized: false,
        error: `API Key 验证失败：${msg}`,
      })
      throw err
    }
  }

  async logout(): Promise<PicccAuthStatusPayload> {
    if (this.accountService) {
      const next = await this.accountService.logout()
      const mapped = mapAccountStateToStatus(next)
      this.updateStatus(mapped)
      return mapped
    }
    this.stopPolling()
    this.activeDeviceCode = null
    await this.creds.clearApiKey()
    this.updateStatus({ phase: 'unauthenticated', authorized: false, account: null })
    return this.currentStatus
  }

  dispose(): void {
    this.stopPolling()
    if (this.accountUnsub) {
      this.accountUnsub()
      this.accountUnsub = null
    }
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer)
      this.pollTimer = null
    }
  }

  private updateStatus(next: PicccAuthStatusPayload): void {
    this.currentStatus = next
    this.bus.emit({ type: 'auth', payload: next })
  }
}
