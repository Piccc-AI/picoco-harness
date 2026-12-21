import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWriteFile, resolvePicccDataDir } from './storage.ts'

export const PICCC_CREDENTIAL_REF = 'PICCC_CN_API_KEY'

export interface CredentialsServiceLike {
  resolve?(ref: ReturnType<typeof credentialRef> | string): Promise<{ value: string; source: string } | string | undefined>
  set?(ref: ReturnType<typeof credentialRef> | string, value: string): Promise<void>
  unset?(ref: ReturnType<typeof credentialRef> | string): Promise<void>
  delete?(ref: ReturnType<typeof credentialRef> | string): Promise<void>
  describe?(ref: ReturnType<typeof credentialRef> | string): Promise<{ present?: boolean; configured?: boolean } | undefined>
}

export interface PicccCredentialStore {
  getApiKey(): Promise<string | null>
  setApiKey(apiKey: string): Promise<void>
  clearApiKey(): Promise<void>
}

export function createCredentialStore(
  getService: () => CredentialsServiceLike | undefined,
): PicccCredentialStore {
  const fallbackFile = join(resolvePicccDataDir(), 'credentials.json')

  const readFallback = (): string | null => {
    try {
      if (!existsSync(fallbackFile)) return null
      const parsed = JSON.parse(readFileSync(fallbackFile, 'utf8')) as { apiKey?: string }
      return typeof parsed.apiKey === 'string' && parsed.apiKey.trim() ? parsed.apiKey.trim() : null
    } catch {
      return null
    }
  }

  const writeFallback = (apiKey: string): void => {
    atomicWriteFile(fallbackFile, `${JSON.stringify({ apiKey }, null, 2)}\n`, 0o600)
  }

  return {
    async getApiKey(): Promise<string | null> {
      const envKey = process.env.PICCC_API_KEY?.trim()
      if (envKey) return envKey

      const svc = getService()
      if (svc?.resolve) {
        try {
          const hit = await svc.resolve(credentialRef(PICCC_CREDENTIAL_REF))
          const val = typeof hit === 'string' ? hit : hit?.value
          if (typeof val === 'string' && val.trim()) return val.trim()
        } catch (_err) {
          // Fall through to local 0600 file.
        }
      }
      return readFallback()
    },

    async setApiKey(apiKey: string): Promise<void> {
      const clean = apiKey.trim()
      if (!clean) throw new Error('API key cannot be empty.')
      const svc = getService()
      if (svc?.set) {
        try {
          await svc.set(credentialRef(PICCC_CREDENTIAL_REF), clean)
        } catch (_err) {
          // Always ensure fallback file is written if host credential store rejects custom ref.
        }
      }
      writeFallback(clean)
    },

    async clearApiKey(): Promise<void> {
      const svc = getService()
      try {
        if (svc?.unset) {
          await svc.unset(credentialRef(PICCC_CREDENTIAL_REF))
        } else if (svc?.delete) {
          await svc.delete(credentialRef(PICCC_CREDENTIAL_REF))
        }
      } catch (_err) {
        // Ignore store error when clearing local session.
      }
      try {
        if (existsSync(fallbackFile)) rmSync(fallbackFile, { force: true })
      } catch {
        // ignore
      }
    },
  }
}
