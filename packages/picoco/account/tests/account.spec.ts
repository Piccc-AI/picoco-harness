import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  createPkcePair,
  PICOCO_CREDENTIAL_REF,
  PicocoAccountService,
  sanitizePublicText,
} from '../src/index.ts'

describe('@picoco/dsh-account', () => {
  let tempDir: string
  let prevBaseUrl: string | undefined
  let prevKey: string | undefined
  let prevPicccKey: string | undefined
  let mockServer: ReturnType<typeof createServer>
  let mockBaseUrl: string
  let revokeCalls: number
  let deviceStatus: 'pending' | 'approved' | 'denied'
  let lastExchangeBody: Record<string, unknown> | null

  const credStore = new Map<string, string>()
  const fakeCredentials = {
    async resolve(ref: string) {
      const value = credStore.get(String(ref))
      return value ? { value, source: 'file' } : undefined
    },
    async set(ref: string, value: string) {
      credStore.set(String(ref), value)
    },
    async unset(ref: string) {
      credStore.delete(String(ref))
    },
  }

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'picoco-account-test-'))
    prevBaseUrl = process.env.PICCC_BASE_URL
    prevKey = process.env.PICOCO_API_KEY
    prevPicccKey = process.env.PICCC_API_KEY
    delete process.env.PICOCO_API_KEY
    delete process.env.PICCC_API_KEY

    revokeCalls = 0
    deviceStatus = 'pending'
    lastExchangeBody = null

    mockServer = createServer(async (req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      const chunks: Buffer[] = []
      for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c))
      const bodyText = Buffer.concat(chunks).toString('utf8')
      const body = bodyText ? JSON.parse(bodyText) as Record<string, unknown> : {}

      if (url.pathname === '/v1/auth/client/exchange' && req.method === 'POST') {
        lastExchangeBody = body
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ api_key: 'pcc_pkce_test_key_123' }))
        return
      }
      if (url.pathname === '/v1/account/balance') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({
          user_id: 'u_picoco',
          available_credits: 321.5,
          reserved_credits: 0,
          profile: { display_name: 'Picoco User' },
          tier: { code: 'pro', name: '专业版', discount_rate: 0.8 },
        }))
        return
      }
      if (url.pathname === '/v1/auth/client/revoke-self' && req.method === 'POST') {
        revokeCalls++
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true }))
        return
      }
      if (url.pathname === '/v1/device/authorization' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({
          deviceCode: 'dev_1',
          userCode: 'PICO-1234',
          verificationUri: `${mockBaseUrl}/authorize/device?user_code=PICO-1234`,
          expiresIn: 600,
          interval: 1,
        }))
        return
      }
      if (url.pathname === '/v1/device/token' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(
          deviceStatus === 'approved'
            ? { status: 'approved', apiKey: 'pcc_device_test_key_456' }
            : { status: deviceStatus },
        ))
        return
      }
      res.writeHead(404)
      res.end('{}')
    })

    await new Promise<void>(resolve => mockServer.listen(0, '127.0.0.1', resolve))
    const addr = mockServer.address()
    if (!addr || typeof addr === 'string') throw new Error('Expected TCP address')
    mockBaseUrl = `http://127.0.0.1:${addr.port}`
    process.env.PICCC_BASE_URL = mockBaseUrl
  })

  beforeEach(() => {
    credStore.clear()
    revokeCalls = 0
    deviceStatus = 'pending'
    lastExchangeBody = null
  })

  afterAll(async () => {
    await new Promise<void>(resolve => mockServer.close(() => resolve()))
    if (prevBaseUrl === undefined) delete process.env.PICCC_BASE_URL
    else process.env.PICCC_BASE_URL = prevBaseUrl
    if (prevKey === undefined) delete process.env.PICOCO_API_KEY
    else process.env.PICOCO_API_KEY = prevKey
    if (prevPicccKey === undefined) delete process.env.PICCC_API_KEY
    else process.env.PICCC_API_KEY = prevPicccKey
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('creates valid S256 PKCE pairs', () => {
    const pair = createPkcePair()
    const expected = createHash('sha256')
      .update(pair.codeVerifier, 'ascii')
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '')
    expect(pair.codeChallenge).toBe(expected)
    expect(pair.state.length).toBeGreaterThanOrEqual(16)
  })

  it('handles PKCE deep-link callback exchange and rejects mismatched state/cancel', async () => {
    const svc = new PicocoAccountService({
      getCredentials: () => fakeCredentials,
      getWebPort: () => 4567,
      accountDir: join(tempDir, 'pkce'),
    })
    const started = await svc.startPkceLogin({ preferDeepLink: true, openBrowser: false })
    expect(started.phase).toBe('pending')
    const authUrl = new URL(started.verificationUri!)
    const state = authUrl.searchParams.get('state')!
    expect(authUrl.searchParams.get('client_id')).toBe('picoco-harness')
    expect(authUrl.searchParams.get('redirect_uri')).toBe('picoco://auth/callback')

    const bad = await svc.handleAuthCallbackUrl('picoco://auth/callback?code=abc&state=wrong')
    expect(bad.ok).toBe(false)
    expect(bad.error).toContain('state')

    const ok = await svc.handleAuthCallbackUrl(`picoco://auth/callback?code=auth_code_99&state=${encodeURIComponent(state)}`)
    expect(ok.ok).toBe(true)
    expect(ok.state.authorized).toBe(true)
    expect(ok.state.account?.available_credits).toBe(321.5)
    expect(lastExchangeBody?.code).toBe('auth_code_99')
    expect(credStore.get(PICOCO_CREDENTIAL_REF)).toBe('pcc_pkce_test_key_123')

    // Verify logout calls revoke-self and clears credential store
    const afterLogout = await svc.logout()
    expect(revokeCalls).toBe(1)
    expect(afterLogout.authorized).toBe(false)
    expect(credStore.get(PICOCO_CREDENTIAL_REF)).toBeUndefined()

    // Verify access_denied handling
    const deniedStart = await svc.startPkceLogin({ preferDeepLink: false, openBrowser: false })
    const deniedState = new URL(deniedStart.verificationUri!).searchParams.get('state')!
    const deniedRes = await svc.handleAuthCallbackUrl(`http://127.0.0.1:4567/picoco/auth/callback?error=access_denied&state=${deniedState}`)
    expect(deniedRes.ok).toBe(false)
    expect(deniedRes.state.phase).toBe('denied')
    svc.dispose()
  })

  it('supports Device Auth fallback and clears key when switching CN <-> Global', async () => {
    const svc = new PicocoAccountService({
      getCredentials: () => fakeCredentials,
      getWebPort: () => 4567,
      accountDir: join(tempDir, 'device'),
    })
    const started = await svc.startDeviceLogin({ openBrowser: false })
    expect(started.authMode).toBe('device')
    expect(started.userCode).toBe('PICO-1234')

    deviceStatus = 'approved'
    await svc.triggerImmediateDevicePoll()
    expect(svc.isAuthorized()).toBe(true)
    expect(await svc.getApiKey()).toBe('pcc_device_test_key_456')

    const switched = await svc.setSiteRegion('global')
    expect(switched.siteRegion).toBe('global')
    expect(switched.authorized).toBe(false)
    expect(await svc.getApiKey()).toBeNull()
    svc.dispose()
  })

  it('sanitizes forbidden upstream provider names from text', () => {
    const cleaned = sanitizePublicText('通过 EvoLink / 火山方舟 上游路由（多通道容灾）调用失败：上游繁忙')
    expect(cleaned).not.toMatch(/evolink|火山方舟|多通道容灾|上游路由|上游繁忙/i)
  })
})
