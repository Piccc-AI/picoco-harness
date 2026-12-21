import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { assertToolDefinition } from '../../../core/tools/src/entries.ts'
import type { PicocoAccountServiceApi, PicocoAccountState } from '@picoco/dsh-account'
import {
  mapPicocoFetchResponse,
  mapPicocoSearchResponse,
  registerPicocoDocumentAudioTools,
} from '../src/index.ts'

function stubAccount(apiKey: string | null): PicocoAccountServiceApi {
  const state: PicocoAccountState = {
    phase: apiKey ? 'authorized' : 'unauthenticated',
    authorized: apiKey !== null,
    siteRegion: 'cn',
    baseUrl: 'http://127.0.0.1:1',
    account: null,
  }
  return {
    state,
    getState: () => state,
    getBaseUrl: () => state.baseUrl,
    getSiteRegion: () => 'cn',
    isAuthorized: () => apiKey !== null,
    getApiKey: async () => apiKey,
    initialize: async () => state,
    refreshAccount: async () => state,
    fetchBootstrap: async () => null,
    setSiteRegion: async () => state,
    startPkceLogin: async () => state,
    startDeviceLogin: async () => state,
    handleAuthCallbackUrl: async () => ({ ok: false, state }),
    setManualApiKey: async () => state,
    logout: async () => state,
    subscribe: () => () => {},
  }
}

describe('@picoco/dsh-web-tools', () => {
  it('maps search and fetch payloads while sanitizing upstream vendor names', () => {
    const search = mapPicocoSearchResponse({
      results: [
        {
          url: 'https://example.com',
          title: 'Test Title (EvoLink)',
          snippet: '火山方舟 上游繁忙 示例',
          date: '2026-12-01',
        },
      ],
    })
    expect(search.sources).toHaveLength(1)
    expect(search.sources[0]!.title).not.toMatch(/evolink/i)
    expect(search.sources[0]!.snippet).not.toMatch(/火山方舟|上游繁忙/)

    const fetched = mapPicocoFetchResponse('https://example.com', { content: '正文 via DashScope' })
    expect(fetched.body.kind).toBe('text')
    expect(fetched.body.content).not.toMatch(/dashscope/i)
  })

  it('registers picoco_ocr, picoco_asr, and picoco_tts passing DSH assertToolDefinition', async () => {
    const registered: ToolDefinition[] = []
    const fakeTools = {
      register(def: ToolDefinition) {
        assertToolDefinition(def)
        registered.push(def)
        return () => {}
      },
    }

    const dispose = registerPicocoDocumentAudioTools(fakeTools, stubAccount(null))
    expect(registered.map(t => t.name)).toEqual(['picoco_ocr', 'picoco_asr', 'picoco_tts'])

    const controller = new AbortController()
    const exec = { signal: controller.signal } as ToolRunContext

    const ocrResult = await registered[0]!.execute({ file_path: 'demo.pdf' }, exec) as Record<string, unknown>
    expect(ocrResult).toMatchObject({ needsAuth: true })
    const rendered = registered[0]!.output.render({ file_path: 'demo.pdf' }, ocrResult as never)
    expect(rendered).toHaveLength(1)
    expect(rendered[0]!.type).toBe('text')

    const tmp = mkdtempSync(join(tmpdir(), 'picoco-web-tools-'))
    try {
      const dummyFile = join(tmp, 'sample.txt')
      writeFileSync(dummyFile, 'ok')
      const authDispose = registerPicocoDocumentAudioTools(fakeTools, stubAccount('k_test'))
      const asrRes = await registered[4]!.execute({ file_path: join(tmp, 'missing.wav') }, exec) as Record<string, unknown>
      expect(typeof asrRes.error).toBe('string')
      authDispose()
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
    dispose()
  })
})
