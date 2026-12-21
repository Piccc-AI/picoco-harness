import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { cloneDefaultConfig, normalizePluginConfig } from '../shared/config-schema.ts'
import type { LocalMediaEntry, PicccPluginConfig } from '../shared/types.ts'

export function resolveDshHome(): string {
  const envHome = process.env.PICOCO_HOME?.trim() || process.env.DSH_HOME?.trim()
  return envHome ? resolve(envHome) : join(homedir(), '.picoco-harness')
}

export function resolvePicccDataDir(): string {
  return join(resolveDshHome(), 'piccc')
}

export function resolvePicccCacheDir(): string {
  return join(resolvePicccDataDir(), 'cache')
}

export function atomicWriteFile(filePath: string, data: string | Buffer, mode?: number): void {
  const dir = dirname(filePath)
  mkdirSync(dir, { recursive: true })
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(tmp, data, mode !== undefined ? { mode } : undefined)
  renameSync(tmp, filePath)
}

export function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!existsSync(filePath)) return fallback
    const raw = readFileSync(filePath, 'utf8')
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function loadConfigFile(): PicccPluginConfig {
  const path = join(resolvePicccDataDir(), 'config.json')
  const raw = readJsonSafe<unknown>(path, null)
  return raw === null ? cloneDefaultConfig() : normalizePluginConfig(raw)
}

export function saveConfigFile(config: PicccPluginConfig): void {
  const path = join(resolvePicccDataDir(), 'config.json')
  atomicWriteFile(path, `${JSON.stringify(config, null, 2)}\n`, 0o600)
}

interface MediaIndexDisk {
  version: 1
  uploadShaCache: Record<string, { fileId: string; url: string; expiresAt?: string }>
  entries: LocalMediaEntry[]
}

export function loadMediaIndex(): MediaIndexDisk {
  const path = join(resolvePicccDataDir(), 'media-index.json')
  const raw = readJsonSafe<Partial<MediaIndexDisk>>(path, {})
  return {
    version: 1,
    uploadShaCache:
      raw.uploadShaCache && typeof raw.uploadShaCache === 'object' ? raw.uploadShaCache : {},
    entries: Array.isArray(raw.entries) ? raw.entries : [],
  }
}

export function saveMediaIndex(index: MediaIndexDisk): void {
  const path = join(resolvePicccDataDir(), 'media-index.json')
  atomicWriteFile(path, `${JSON.stringify(index, null, 2)}\n`, 0o600)
}

const LEAK_REGEX =
  /\b(evolink|apimart|volcengine|dashscope|viapi)\b|火山方舟|阿里云百炼|多通道容灾|高可用聚合|优先直连|官方通道|特价渠道|路由/i

export function sanitizePublicText(raw: string | undefined | null): string {
  if (!raw) return ''
  if (!LEAK_REGEX.test(raw)) return raw
  return raw
    .replace(/（[^）]*(?:evolink|apimart|volcengine|火山方舟|阿里云|容灾|通道|路由)[^）]*）/gi, '')
    .replace(/\([^)]*(?:evolink|apimart|volcengine|route|failover|channel)[^)]*\)/gi, '')
    .replace(/\b(?:evolink|apimart|volcengine|dashscope|viapi)\b/gi, 'Piccc')
    .replace(/火山方舟|阿里云百炼/gi, 'Piccc')
    .replace(/多通道容灾/g, '高稳定引擎')
    .replace(/高可用聚合/g, '高性能引擎')
    .replace(/优先直连/g, '高速引擎')
    .replace(/官方通道/g, '官方版')
    .replace(/特价渠道/g, '特价版')
    .replace(/路由/g, '模型')
    .replace(/\s{2,}/g, ' ')
    .trim()
}
