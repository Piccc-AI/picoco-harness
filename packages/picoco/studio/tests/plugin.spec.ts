import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { assertToolDefinition } from '../../../core/tools/src/entries.ts'
import type { PicocoAccountServiceApi, PicocoAccountState } from '@picoco/dsh-account'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  cloneDefaultConfig,
  mergePluginConfig,
  normalizePluginConfig,
} from '../src/shared/config-schema.ts'
import { PicccAuthFlowManager } from '../src/host/auth-flow.ts'
import { createCredentialStore, PICCC_CREDENTIAL_REF } from '../src/host/credentials.ts'
import { resolveEffectiveModel, resolveGenerationParams } from '../src/host/defaults.ts'
import { PicccEventsBus } from '../src/host/events-bus.ts'
import { PicccMediaStore } from '../src/host/media-store.ts'
import { PicccClient } from '../src/host/piccc-client.ts'
import { registerPicccSystemPrompt } from '../src/host/prompt.ts'
import { mountPicccRoutes, type WebServerServiceLike } from '../src/host/routes.ts'
import { sanitizePublicText } from '../src/host/storage.ts'
import { PicccTaskRunner } from '../src/host/task-runner.ts'
import { registerPicccTools } from '../src/host/tools.ts'

function makeSolidPng(width: number, height: number, r: number, g: number, b: number): Buffer {
  const png = new PNG({ width, height })
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = r
    png.data[i + 1] = g
    png.data[i + 2] = b
    png.data[i + 3] = 255
  }
  return PNG.sync.write(png)
}

describe('dsh-piccc core', () => {
  let tempDir: string
  let prevDshHome: string | undefined
  let prevBaseUrl: string | undefined
  let mockServer: ReturnType<typeof createServer>
  let mockBaseUrl: string
  let authApproved = false

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'dsh-piccc-test-'))
    prevDshHome = process.env.DSH_HOME
    prevBaseUrl = process.env.PICCC_BASE_URL
    process.env.DSH_HOME = tempDir

    mockServer = createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      if (url.pathname === '/v1/device/authorization' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            deviceCode: 'dev_test_1',
            userCode: 'PICC-TEST-0001',
            verificationUri: `${mockBaseUrl}/authorize/device?user_code=PICC-TEST-0001&auto=1&sig=test`,
            expiresIn: 600,
            interval: 2,
            autoApprove: true,
          }),
        )
        return
      }
      if (url.pathname === '/v1/device/token' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify(
            authApproved ? { status: 'approved', apiKey: 'pcc_live_mock_key_123456' } : { status: 'pending', apiKey: null },
          ),
        )
        return
      }
      if (url.pathname === '/v1/account/balance') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            user_id: 'usr_1',
            available_credits: 500,
            reserved_credits: 0,
            profile: { display_name: '测试创作者', avatar_url: null },
            free_quotas: [],
            tier: { code: 'gold', name: '黄金会员', discount_rate: 0.9 },
          }),
        )
        return
      }
      if (url.pathname === '/v1/models') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            data: [
              {
                id: 'nano-banana-3-ext',
                object: 'model',
                category: 'image',
                display_name: 'Nano Banana 3 Ext',
                description: '高清生图',
                parameters: {
                  input_schema: {
                    type: 'object',
                    properties: {
                      aspect_ratio: { type: 'string', enum: ['auto', '1:1', '16:9'], default: 'auto' },
                      resolution: { type: 'string', enum: ['1K', '2K', '4K'], default: '2K' },
                      output_format: { type: 'string', enum: ['png', 'jpeg'], default: 'png' },
                      background: { type: 'string', enum: ['auto', 'transparent', 'opaque'], default: 'auto' },
                      n: { type: 'integer', minimum: 1, maximum: 1, default: 1 },
                    },
                  },
                },
              },
            ],
          }),
        )
        return
      }
      res.writeHead(404)
      res.end('{}')
    })

    await new Promise<void>((resolve) => {
      mockServer.listen(0, '127.0.0.1', () => resolve())
    })
    const addr = mockServer.address() as { port: number }
    mockBaseUrl = `http://127.0.0.1:${addr.port}`
    process.env.PICCC_BASE_URL = mockBaseUrl
  })

  afterAll(async () => {
    await new Promise<void>(resolve => mockServer.close(() => resolve()))
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    if (prevBaseUrl === undefined) delete process.env.PICCC_BASE_URL
    else process.env.PICCC_BASE_URL = prevBaseUrl
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('normalizes and merges plugin config with safe built-in defaults', () => {
    const def = cloneDefaultConfig()
    expect(def.image.model).toBe('nano-banana-3-ext')
    expect(def.video.model).toBe('seedance-2.5')
    expect(def.audio.model).toBe('seed-audio-1.5')
    expect(def.productSkill.model).toBe('auto')

    const patched = mergePluginConfig(def, {
      image: { resolution: '4K', n: 99 },
      approvalCreditThreshold: -5,
    })
    expect(patched.image.resolution).toBe('4K')
    expect(patched.image.n).toBe(8)
    expect(patched.approvalCreditThreshold).toBe(0)
    expect(normalizePluginConfig(null).tools.eraser).toBe('tool-eraser')
  })

  it('resolves 3-layer defaults and safely clamps incompatible cross-model parameters', () => {
    const cfg = mergePluginConfig(cloneDefaultConfig(), {
      image: { model: 'nano-banana-3-ext', aspect_ratio: '21:9', resolution: '8K', n: 4, output_format: 'jpeg', background: 'transparent' },
      modelOverrides: { 'nano-banana-3-ext': { resolution: '2K' } },
    })

    const model = resolveEffectiveModel('image', undefined, cfg)
    expect(model).toBe('nano-banana-3-ext')

    const resolved = resolveGenerationParams(
      'image',
      { aspect_ratio: '3:4' },
      cfg,
      {
        id: 'nano-banana-3-ext',
        object: 'model',
        category: 'image',
        display_name: 'NB 3 Ext',
        parameters: {
          input_schema: {
            properties: {
              aspect_ratio: { type: 'string', enum: ['auto', '1:1', '16:9'], default: 'auto' },
              resolution: { type: 'string', enum: ['1K', '2K', '4K'], default: '2K' },
              output_format: { type: 'string', enum: ['png', 'jpeg'], default: 'png' },
              background: { type: 'string', enum: ['auto', 'transparent', 'opaque'], default: 'auto' },
              n: { type: 'integer', minimum: 1, maximum: 1, default: 1 },
            },
          },
        },
      },
    )

    expect(resolved.params.aspect_ratio).toBe('auto')
    expect(resolved.params.resolution).toBe('2K')
    expect(resolved.params.n).toBe(1)
    expect(resolved.params.output_format).toBe('png')
    expect(resolved.warnings.length).toBeGreaterThanOrEqual(2)
  })

  it('sanitizes upstream channel names and validates SSRF proxy allowlist', () => {
    const clean = sanitizePublicText('来自 EvoLink / APIMart / VIAPI / 火山方舟 的多通道容灾路由')
    for (const forbidden of ['evolink', 'apimart', 'viapi', '火山方舟', '多通道容灾', '路由']) {
      expect(clean.toLowerCase()).not.toContain(forbidden.toLowerCase())
    }

    const client = new PicccClient(async () => null)
    expect(client.isTrustedMediaUrl('https://picccai.cn/api/media/ast_1')).toBe(true)
    expect(client.isTrustedMediaUrl('https://cdn.picccai.cn/a.png')).toBe(true)
    expect(client.isTrustedMediaUrl('http://169.254.169.254/latest/meta-data')).toBe(false)
    expect(client.isTrustedMediaUrl('https://evil.example.org/payload.png')).toBe(false)
  })

  it('completes one-click browser auth flow immediately upon notify poll', async () => {
    const bus = new PicccEventsBus()
    const creds = createCredentialStore(() => undefined)
    const client = new PicccClient(() => creds.getApiKey())
    const auth = new PicccAuthFlowManager(client, creds, bus)

    const started = await auth.startBrowserAuth(false)
    expect(started.phase).toBe('pending')
    expect(started.userCode).toBe('PICC-TEST-0001')

    authApproved = true
    await auth.triggerImmediatePoll()
    const after = auth.getStatusSnapshot()
    expect(after.authorized).toBe(true)
    expect(after.account?.profile?.display_name).toBe('测试创作者')
    expect(await creds.getApiKey()).toBe('pcc_live_mock_key_123456')

    auth.dispose()
  })

  it('stitches multi-panel PNG images to exact 790px width vertical long image', async () => {
    const client = new PicccClient(async () => null)
    const store = new PicccMediaStore(client, () => undefined)
    const p1 = join(tempDir, 'panel1.png')
    const p2 = join(tempDir, 'panel2.png')
    const out = join(tempDir, 'stitched-790.png')
    const fs = await import('node:fs')
    fs.writeFileSync(p1, makeSolidPng(1580, 1000, 255, 0, 0))
    fs.writeFileSync(p2, makeSolidPng(395, 500, 0, 128, 255))

    const res = await store.stitchLongImage790([p1, p2], out, { cwd: tempDir })
    expect(res.width).toBe(790)
    expect(res.height).toBe(500 + 1000)
    expect(res.panelCount).toBe(2)
    expect(existsSync(out)).toBe(true)

    const decoded = PNG.sync.read(readFileSync(out))
    expect(decoded.width).toBe(790)
    expect(decoded.height).toBe(1500)
  })

  it('mounts host routes and serves state/config/SSRF-protected proxy', async () => {
    const routes: Array<{
      kind: string
      path: string
      auth?: string
      handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
    }> = []
    const fakeServer: WebServerServiceLike = {
      port: 39100,
      register(r) {
        routes.push(r)
        return () => {}
      },
    }
    const bus = new PicccEventsBus()
    const creds = createCredentialStore(() => undefined)
    const client = new PicccClient(() => creds.getApiKey())
    const auth = new PicccAuthFlowManager(client, creds, bus)
    const media = new PicccMediaStore(client, () => undefined)
    let cfg = cloneDefaultConfig()
    const runner = new PicccTaskRunner(client, media, bus, () => cfg)

    mountPicccRoutes(fakeServer, {
      client,
      auth,
      media,
      runner,
      bus,
      getConfig: () => cfg,
      setConfig: (n) => {
        cfg = n
      },
      getTrustedHosts: () => [],
      resolveWorkspaceCwd: () => tempDir,
    })

    const notifyRoute = routes.find(r => r.kind === 'exact' && r.path === '/piccc/auth/notify')!
    expect(notifyRoute.auth).toBe('anonymous')

    const prefixRoute = routes.find(r => r.kind === 'prefix' && r.path === '/piccc')!
    expect(prefixRoute).toBeDefined()
    const mockHttp = createServer((req: IncomingMessage, res: ServerResponse) => {
      void prefixRoute.handler(req, res)
    })
    await new Promise<void>(resolve => mockHttp.listen(0, '127.0.0.1', () => resolve()))
    const { port } = mockHttp.address() as { port: number }

    try {
      const stateResp = await fetch(`http://127.0.0.1:${port}/piccc/api/state`)
      expect(stateResp.status).toBe(200)
      const stateJson = (await stateResp.json()) as { auth: { authorized: boolean } }
      expect(stateJson.auth.authorized).toBe(true)

      const ssrfResp = await fetch(
        `http://127.0.0.1:${port}/piccc/media/proxy?url=${encodeURIComponent('http://169.254.169.254/latest')}`,
      )
      expect(ssrfResp.status).toBe(403)
    } finally {
      auth.dispose()
      await new Promise<void>(resolve => mockHttp.close(() => resolve()))
    }
  })

  it('registers systemPrompt.context with text() and 9 valid DSH tools', () => {
    const bus = new PicccEventsBus()
    const creds = createCredentialStore(() => undefined)
    const client = new PicccClient(() => creds.getApiKey())
    const auth = new PicccAuthFlowManager(client, creds, bus)
    const media = new PicccMediaStore(client, () => undefined)
    const cfg = cloneDefaultConfig()
    const runner = new PicccTaskRunner(client, media, bus, () => cfg)

    let capturedCtx: { text: (params: { agent?: { session?: { id?: string } } }) => string } | undefined
    registerPicccSystemPrompt(
      {
        context(c) {
          capturedCtx = c
          return () => {}
        },
      },
      { auth, media, getConfig: () => cfg },
    )
    expect(typeof capturedCtx?.text).toBe('function')
    expect(capturedCtx?.text({})).toContain('皮可 AI')

    const registeredTools: Array<{
      name?: string
      output?: { schema?: { type?: string }; render?: unknown }
      execute?: unknown
    }> = []
    registerPicccTools(
      {
        register(t) {
          registeredTools.push(t)
          return () => {}
        },
      },
      {
        client,
        auth,
        media,
        runner,
        getConfig: () => cfg,
        getApproval: () => undefined,
        resolveWorkspaceCwd: () => tempDir,
      },
    )
    expect(registeredTools.map(t => t.name)).toHaveLength(9)
    for (const tool of registeredTools) {
      expect(tool.output?.schema?.type).toBe('object')
      expect(typeof tool.output?.render).toBe('function')
      expect(typeof tool.execute).toBe('function')
    }
    auth.dispose()
  })

  it('stores credentials using strictly POSIX ref string compatible with DSH credentials service', async () => {
    const calls: Array<{ op: string; ref: unknown; value?: string }> = []
    const backing = new Map<string, string>()
    const creds = createCredentialStore(() => ({
      async resolve(ref) {
        calls.push({ op: 'resolve', ref })
        return backing.get(ref)
      },
      async set(ref, value) {
        calls.push({ op: 'set', ref, value })
        backing.set(ref, value)
      },
      async unset(ref) {
        calls.push({ op: 'unset', ref })
        backing.delete(ref)
      },
    }))

    expect(PICCC_CREDENTIAL_REF).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/)
    await creds.setApiKey('pcc_test_secret_123')
    expect(await creds.getApiKey()).toBe('pcc_test_secret_123')
    await creds.clearApiKey()
    expect(await creds.getApiKey()).toBeNull()

    expect(calls.length).toBeGreaterThanOrEqual(3)
    for (const c of calls) {
      expect(typeof c.ref).toBe('string')
      expect(c.ref).toBe(PICCC_CREDENTIAL_REF)
    }
  })

  it('delegates auth flow to picocoAccount and passes assertToolDefinition for all 9 tools', async () => {
    let state: PicocoAccountState = {
      phase: 'unauthenticated',
      authorized: false,
      siteRegion: 'cn',
      baseUrl: mockBaseUrl,
      account: null,
    }
    const listeners = new Set<(s: PicocoAccountState) => void>()
    const emit = (next: PicocoAccountState) => {
      state = next
      for (const l of listeners) l(next)
    }
    const fakeAccount: PicocoAccountServiceApi = {
      get state() { return state },
      getState: () => state,
      getBaseUrl: () => state.baseUrl,
      getSiteRegion: () => state.siteRegion,
      isAuthorized: () => state.authorized,
      getApiKey: async () => (state.authorized ? 'pcc_delegated_key' : null),
      initialize: async () => state,
      refreshAccount: async () => state,
      fetchBootstrap: async () => null,
      setSiteRegion: async (r) => { emit({ ...state, siteRegion: r }); return state },
      startPkceLogin: async () => {
        emit({ ...state, phase: 'pending', authMode: 'pkce', verificationUri: 'https://picccai.cn/authorize/client' })
        return { ...state, browserLaunched: true }
      },
      startDeviceLogin: async () => state,
      handleAuthCallbackUrl: async () => ({ ok: true, state }),
      setManualApiKey: async () => {
        emit({ ...state, phase: 'authorized', authorized: true, authMode: 'manual' })
        return state
      },
      logout: async () => {
        emit({ ...state, phase: 'unauthenticated', authorized: false, account: null })
        return state
      },
      subscribe: (l) => { listeners.add(l); return () => listeners.delete(l) },
    }

    const bus = new PicccEventsBus()
    const creds = createCredentialStore(() => undefined)
    const client = new PicccClient(() => fakeAccount.getApiKey(), () => fakeAccount.getBaseUrl())
    const auth = new PicccAuthFlowManager(client, creds, bus, fakeAccount)
    const media = new PicccMediaStore(client, () => undefined)
    const cfg = cloneDefaultConfig()
    const runner = new PicccTaskRunner(client, media, bus, () => cfg)

    const events: string[] = []
    bus.subscribe((e) => { if (e.type === 'auth') events.push((e.payload as { phase: string }).phase) })

    const started = await auth.startBrowserAuth(false)
    expect(started.phase).toBe('pending')
    expect(started.browserLaunched).toBe(true)
    await auth.setManualApiKey('pcc_x')
    expect(auth.getStatusSnapshot().authorized).toBe(true)
    await auth.logout()
    expect(auth.getStatusSnapshot().authorized).toBe(false)
    expect(events).toContain('authorized')

    const registered: ToolDefinition[] = []
    const dispose = registerPicccTools(
      {
        register(def) {
          assertToolDefinition(def as unknown as ToolDefinition)
          registered.push(def as unknown as ToolDefinition)
          return () => {}
        },
      },
      {
        client,
        auth,
        media,
        runner,
        getConfig: () => cfg,
        getApproval: () => undefined,
        resolveWorkspaceCwd: () => tempDir,
      },
    )
    expect(registered).toHaveLength(9)
    dispose()
    auth.dispose()
  })
})
