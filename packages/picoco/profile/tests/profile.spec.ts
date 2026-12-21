import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as yaml from 'js-yaml'
import { describe, expect, it } from 'vitest'

interface PatchEntry {
  id?: string
  name?: string
  disabled?: boolean
  config?: Record<string, unknown>
  insert?: PatchEntry[]
}

describe('@picoco/dsh-profile', () => {
  it('mounts @picoco/* suite, sets 8折 DeepSeek default, and disables telemetry & DeepSeek UI', () => {
    const patchPath = join(import.meta.dirname, '..', 'cordis.patch.yml')
    const doc = yaml.load(readFileSync(patchPath, 'utf8')) as PatchEntry[]
    expect(Array.isArray(doc)).toBe(true)

    const inserted = doc.flatMap(row => row.insert ?? [])
    expect(inserted.map(row => row.name)).toEqual([
      '@picoco/dsh-account',
      '@picoco/dsh-llm',
      '@picoco/dsh-web-tools',
      '@picoco/dsh-studio',
    ])

    const byId = new Map(doc.filter(r => r.id).map(r => [r.id!, r]))
    expect(byId.get('agent-default-model')?.config).toEqual({
      provider: 'picoco-deepseek',
      model: 'deepseek-v4.1-flash',
    })
    expect(byId.get('web')?.config).toEqual({
      searchProvider: 'picoco-search',
      fetchProvider: 'picoco-fetch',
    })

    for (const id of [
      'session-telemetry-otel',
      'desktop-product-telemetry',
      'product-analytics',
      'remote-config',
      'llm-deepseek-account',
      'ui-settings-account',
      'ui-account-notifications',
      'ui-brand-official',
      'deepseek-account',
      'deepseek-auth',
      'llm-deepseek',
      'web-search-deepseek',
      'web-deepseek-api',
      'deepseek-chat-import',
      'session-log-deepseek',
      'ui-settings-session-log',
      'plugin-package-inventory-deepseek',
      'ui-message-feedback',
      'command-feedback',
      'message-feedback',
    ]) {
      expect(byId.get(id)?.disabled, `expected ${id} to be disabled`).toBe(true)
    }
  })
})
