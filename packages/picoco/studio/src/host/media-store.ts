import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path'
import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'
import type { LocalMediaEntry, PicccPluginConfig, PicccTaskDto } from '../shared/types.ts'
import type { PicccClient } from './piccc-client.ts'
import { loadMediaIndex, resolvePicccCacheDir, saveMediaIndex } from './storage.ts'

export interface AttachmentStoreLike {
  readImage?(ref: unknown, signal?: AbortSignal): Promise<{ bytes: Uint8Array; mimeType?: string }>
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
}

const EXT_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
}

function sanitizeSlug(raw: string | undefined): string {
  const s = (raw ?? 'output')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28)
  return s || 'output'
}

function formatFilename(
  template: string,
  kind: string,
  prompt: string | undefined,
  idSuffix: string,
  ext: string,
): string {
  const d = new Date()
  const date = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  const stem = template
    .replaceAll('{date}', date)
    .replaceAll('{kind}', kind)
    .replaceAll('{slug}', sanitizeSlug(prompt))
    .replaceAll('{id}', idSuffix.slice(0, 8))
    .replace(/[<>:"/\\|?*]+/g, '_')
  return `${stem}${ext}`
}

export class PicccMediaStore {
  private readonly client: PicccClient
  private readonly getAttachments: () => AttachmentStoreLike | undefined

  constructor(client: PicccClient, getAttachments: () => AttachmentStoreLike | undefined) {
    this.client = client
    this.getAttachments = getAttachments
  }

  listEntries(sessionId?: string): LocalMediaEntry[] {
    const idx = loadMediaIndex()
    const list = sessionId
      ? idx.entries.filter(e => e.sessionId === sessionId)
      : idx.entries
    return list.slice().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  }

  getEntryByIdOrAssetId(idOrAssetId: string): LocalMediaEntry | undefined {
    const idx = loadMediaIndex()
    return idx.entries.find(e => e.id === idOrAssetId || e.assetId === idOrAssetId)
  }

  getLastInSession(sessionId: string | undefined, kind?: 'image' | 'video' | 'audio'): LocalMediaEntry | undefined {
    const idx = loadMediaIndex()
    const filtered = idx.entries.filter(
      e => (!sessionId || e.sessionId === sessionId) && (!kind || e.kind === kind),
    )
    return filtered.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]
  }

  async resolveReference(
    input: string,
    options: { sessionId?: string; cwd?: string; purpose?: string } = {},
  ): Promise<{ fileId?: string; url?: string; localEntry?: LocalMediaEntry }> {
    const trimmed = input.trim()
    if (!trimmed) throw new Error('Empty reference input.')

    if (/^(last|last_image|last_video|latest|上一张|上一个)$/i.test(trimmed)) {
      const wantKind = /video/i.test(trimmed) ? 'video' : 'image'
      const last = this.getLastInSession(options.sessionId, wantKind)
      if (!last) throw new Error('当前会话中还没有可引用的最近生成媒体。')
      if (last.assetId && !last.assetId.startsWith('out_')) {
        return { fileId: last.assetId, localEntry: last }
      }
      if (last.localPath && existsSync(last.localPath)) {
        const up = await this.uploadLocalBuffer(readFileSync(last.localPath), basename(last.localPath), last.mimeType, options.purpose)
        return { fileId: up.fileId, localEntry: last }
      }
      if (last.remoteUrl) return { url: last.remoteUrl, localEntry: last }
    }

    // Known local media id or Piccc asset_id
    const known = this.getEntryByIdOrAssetId(trimmed)
    if (known) {
      if (known.assetId && !known.assetId.startsWith('out_')) {
        return { fileId: known.assetId, localEntry: known }
      }
      if (known.localPath && existsSync(known.localPath)) {
        const up = await this.uploadLocalBuffer(readFileSync(known.localPath), basename(known.localPath), known.mimeType, options.purpose)
        return { fileId: up.fileId, localEntry: known }
      }
      if (known.remoteUrl) return { url: known.remoteUrl, localEntry: known }
    }

    // Piccc asset/file ID directly
    if (/^(ast|file)_[\w-]+$/i.test(trimmed) && trimmed.length >= 10) {
      return { fileId: trimmed }
    }

    // HTTP/HTTPS URL
    if (/^https?:\/\//i.test(trimmed)) {
      return { url: trimmed }
    }

    // Data URL (e.g. from Canvas mask)
    if (trimmed.startsWith('data:')) {
      const m = /^data:([^;]+);base64,(.+)$/s.exec(trimmed)
      if (!m) throw new Error('Invalid data URL.')
      const mime = m[1]
      const buf = Buffer.from(m[2], 'base64')
      const ext = MIME_TO_EXT[mime.toLowerCase()] ?? '.png'
      const up = await this.uploadLocalBuffer(buf, `mask${ext}`, mime, options.purpose)
      return { fileId: up.fileId }
    }

    // Local filesystem path (absolute or relative to cwd)
    const candidatePath = isAbsolute(trimmed)
      ? trimmed
      : options.cwd
        ? resolve(options.cwd, trimmed)
        : resolve(trimmed)
    if (existsSync(candidatePath) && statSync(candidatePath).isFile()) {
      const ext = extname(candidatePath).toLowerCase()
      const mime = EXT_TO_MIME[ext] ?? 'application/octet-stream'
      const bytes = readFileSync(candidatePath)
      const up = await this.uploadLocalBuffer(bytes, basename(candidatePath), mime, options.purpose)
      return { fileId: up.fileId }
    }

    // DSH attachment reference fallback
    const attStore = this.getAttachments()
    if (attStore?.readImage) {
      try {
        const img = await attStore.readImage(trimmed)
        if (img?.bytes) {
          const mime = img.mimeType || 'image/png'
          const ext = MIME_TO_EXT[mime] ?? '.png'
          const up = await this.uploadLocalBuffer(Buffer.from(img.bytes), `attachment${ext}`, mime, options.purpose)
          return { fileId: up.fileId }
        }
      } catch {
        // ignore if not an attachment ref
      }
    }

    throw new Error(`无法解析参考媒体路径或 ID：${trimmed}`)
  }

  async uploadLocalBuffer(
    bytes: Buffer,
    filename: string,
    mimeType: string,
    purpose = 'reference',
  ): Promise<{ fileId: string; url: string }> {
    const sha = createHash('sha256').update(bytes).digest('hex')
    const idx = loadMediaIndex()
    const cached = idx.uploadShaCache[sha]
    if (cached && (!cached.expiresAt || new Date(cached.expiresAt).getTime() > Date.now() + 60_000)) {
      return { fileId: cached.fileId, url: cached.url }
    }
    const uploaded = await this.client.uploadFile(bytes, filename, mimeType, purpose)
    const fileId = uploaded.fileId || uploaded.id
    idx.uploadShaCache[sha] = {
      fileId,
      url: uploaded.url,
      expiresAt: uploaded.expiresAt,
    }
    saveMediaIndex(idx)
    return { fileId, url: uploaded.url }
  }

  async ingestTaskOutputs(
    task: PicccTaskDto,
    options: {
      sessionId?: string
      cwd?: string
      config: PicccPluginConfig
      saveTo?: string
      parentAssetId?: string
    },
  ): Promise<LocalMediaEntry[]> {
    if (task.status !== 'succeeded') return []
    const items = this.extractDownloadableItems(task)
    if (items.length === 0) return []

    const cacheDir = resolvePicccCacheDir()
    mkdirSync(cacheDir, { recursive: true })

    const idx = loadMediaIndex()
    const created: LocalMediaEntry[] = []

    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const existing = idx.entries.find(
        e => e.taskId === task.id && ((item.assetId && e.assetId === item.assetId) || e.remoteUrl === item.url),
      )
      if (existing && existsSync(existing.localPath)) {
        if (options.saveTo && !existing.workspacePath) {
          const targetPath = this.resolveTargetSavePath(options.saveTo, options.cwd, i, items.length, existing.localPath)
          mkdirSync(dirname(targetPath), { recursive: true })
          copyFileSync(existing.localPath, targetPath)
          existing.workspacePath = targetPath
          saveMediaIndex(idx)
        }
        created.push(existing)
        continue
      }

      try {
        const resp = await fetch(item.url)
        if (!resp.ok) continue
        const buf = Buffer.from(await resp.arrayBuffer())
        const mime = (item.mimeType || resp.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim()
        const ext = MIME_TO_EXT[mime.toLowerCase()] || extname(new URL(item.url).pathname) || '.bin'
        const localId = `loc_${randomUUID().replace(/-/g, '').slice(0, 16)}`
        const fname = formatFilename(options.config.filenameTemplate, item.kind, task.prompt, `${task.id}_${i}`, ext)
        const cachePath = join(cacheDir, `${localId}${ext}`)
        writeFileSync(cachePath, buf)

        let workspacePath: string | undefined
        if (options.saveTo) {
          workspacePath = this.resolveTargetSavePath(options.saveTo, options.cwd, i, items.length, cachePath)
          mkdirSync(dirname(workspacePath), { recursive: true })
          copyFileSync(cachePath, workspacePath)
        } else if (options.config.saveStrategy === 'workspace' && options.cwd) {
          const outDir = isAbsolute(options.config.workspaceDir)
            ? options.config.workspaceDir
            : resolve(options.cwd, options.config.workspaceDir)
          workspacePath = join(outDir, fname)
          mkdirSync(dirname(workspacePath), { recursive: true })
          copyFileSync(cachePath, workspacePath)
        }

        const entry: LocalMediaEntry = {
          id: localId,
          assetId: item.assetId,
          taskId: task.id,
          sessionId: options.sessionId,
          kind: item.kind,
          mimeType: mime,
          modelCode: task.model,
          prompt: task.prompt,
          title: item.label || task.prompt?.slice(0, 48) || task.model,
          localPath: cachePath,
          workspacePath,
          remoteUrl: item.url,
          proxyUrl: `/piccc/media/local/${localId}`,
          width: item.width,
          height: item.height,
          durationMs: item.durationMs,
          parentAssetId: options.parentAssetId,
          createdAt: new Date().toISOString(),
          sizeBytes: buf.byteLength,
        }
        idx.entries.push(entry)
        created.push(entry)
      } catch {
        // Non-fatal: remote URL still works through proxy
      }
    }

    this.pruneCacheLru(idx, options.config.cacheMaxMb)
    saveMediaIndex(idx)
    return created
  }

  saveEntryToWorkspace(entryIdOrAssetId: string, cwd: string, relativeOrAbsPath?: string): string {
    const idx = loadMediaIndex()
    const entry = idx.entries.find(e => e.id === entryIdOrAssetId || e.assetId === entryIdOrAssetId)
    if (!entry || !existsSync(entry.localPath)) {
      throw new Error('找不到本地缓存文件。')
    }
    const dest = relativeOrAbsPath
      ? isAbsolute(relativeOrAbsPath)
        ? relativeOrAbsPath
        : resolve(cwd, relativeOrAbsPath)
      : resolve(cwd, '.piccc-outputs', basename(entry.localPath))
    mkdirSync(dirname(dest), { recursive: true })
    copyFileSync(entry.localPath, dest)
    entry.workspacePath = dest
    saveMediaIndex(idx)
    return dest
  }

  async stitchLongImage790(
    inputs: string[],
    outputPath: string,
    options: { cwd?: string; sessionId?: string } = {},
  ): Promise<{ outputPath: string; width: number; height: number; panelCount: number }> {
    if (!inputs || inputs.length === 0) {
      throw new Error('请至少提供 1 张图片用于拼接 790px 详情长图。')
    }
    const targetWidth = 790
    const panels: Array<{ width: number; height: number; data: Buffer }> = []

    for (const inp of inputs) {
      const rawBuf = await this.loadImageBytes(inp, options)
      const decoded = decodeRasterImage(rawBuf)
      const resized = resizeRgbaBilinear(decoded.data, decoded.width, decoded.height, targetWidth)
      panels.push(resized)
    }

    const totalHeight = panels.reduce((sum, p) => sum + p.height, 0)
    const outPng = new PNG({ width: targetWidth, height: totalHeight })
    let offsetY = 0
    for (const p of panels) {
      p.data.copy(outPng.data, offsetY * targetWidth * 4)
      offsetY += p.height
    }

    const absOut = isAbsolute(outputPath)
      ? outputPath
      : options.cwd
        ? resolve(options.cwd, outputPath)
        : resolve(resolvePicccCacheDir(), outputPath)
    mkdirSync(dirname(absOut), { recursive: true })
    const pngBuffer = PNG.sync.write(outPng)
    writeFileSync(absOut, pngBuffer)

    return {
      outputPath: absOut,
      width: targetWidth,
      height: totalHeight,
      panelCount: panels.length,
    }
  }

  private async loadImageBytes(
    input: string,
    options: { cwd?: string; sessionId?: string },
  ): Promise<Buffer> {
    const entry = this.getEntryByIdOrAssetId(input)
    if (entry?.localPath && existsSync(entry.localPath)) {
      return readFileSync(entry.localPath)
    }
    if (entry?.remoteUrl) {
      const r = await fetch(entry.remoteUrl)
      if (!r.ok) throw new Error(`下载图片失败: ${r.status}`)
      return Buffer.from(await r.arrayBuffer())
    }
    if (/^https?:\/\//i.test(input)) {
      if (!this.client.isTrustedMediaUrl(input)) {
        throw new Error('仅支持从受信任的皮可图片地址拼接长图。')
      }
      const r = await fetch(input)
      if (!r.ok) throw new Error(`下载图片失败: ${r.status}`)
      return Buffer.from(await r.arrayBuffer())
    }
    const abs = isAbsolute(input) ? input : options.cwd ? resolve(options.cwd, input) : resolve(input)
    if (existsSync(abs)) return readFileSync(abs)
    throw new Error(`找不到要拼接的图片：${input}`)
  }

  private resolveTargetSavePath(
    saveTo: string,
    cwd: string | undefined,
    idx: number,
    total: number,
    fallbackFile: string,
  ): string {
    const resolved = isAbsolute(saveTo) ? saveTo : cwd ? resolve(cwd, saveTo) : resolve(saveTo)
    if (total <= 1 && extname(resolved)) return resolved
    if (extname(resolved)) {
      const stem = resolved.slice(0, -extname(resolved).length)
      return `${stem}_${idx + 1}${extname(resolved)}`
    }
    return join(resolved, basename(fallbackFile))
  }

  private extractDownloadableItems(task: PicccTaskDto): Array<{
    assetId?: string
    url: string
    kind: 'image' | 'video' | 'audio' | 'svg'
    mimeType?: string | null
    width?: number | null
    height?: number | null
    durationMs?: number | null
    label?: string | null
  }> {
    const out = task.output
    if (out) {
      if (out.kind === 'svg' && out.svgs?.length) {
        return out.svgs.map(s => ({
          assetId: s.asset_id,
          url: s.url,
          kind: 'svg',
          mimeType: s.mime_type ?? 'image/svg+xml',
          width: s.width,
          height: s.height,
        }))
      }
      if (out.kind === 'layered_image') {
        const list = [
          ...(out.composite ? [{ ...out.composite, label: 'composite' }] : []),
          ...(out.layers ?? []),
        ]
        if (list.length > 0) {
          return list.map(l => ({
            assetId: l.asset_id,
            url: l.url,
            kind: 'image',
            mimeType: l.mime_type ?? 'image/png',
            width: l.width,
            height: l.height,
            label: l.label,
          }))
        }
      }
      if (out.kind === 'video' && out.videos?.length) {
        return out.videos.map(v => ({
          assetId: v.asset_id,
          url: v.url,
          kind: 'video',
          mimeType: v.mime_type ?? 'video/mp4',
          width: v.width,
          height: v.height,
          durationMs: v.duration_ms,
          label: v.label,
        }))
      }
      if (out.kind === 'audio' && out.audios?.length) {
        return out.audios.map(a => ({
          assetId: a.asset_id,
          url: a.url,
          kind: 'audio',
          mimeType: a.mime_type ?? 'audio/mpeg',
          durationMs: a.duration_ms,
          label: a.label,
        }))
      }
      if (out.kind === 'tool' && out.items?.length) {
        return out.items.map(it => ({
          assetId: it.asset_id,
          url: it.url,
          kind: it.media_kind === 'video' ? 'video' : it.media_kind === 'audio' ? 'audio' : 'image',
          mimeType: it.mime_type,
          width: it.width,
          height: it.height,
          label: it.label,
        }))
      }
      if (out.images?.length) {
        return out.images.map(im => ({
          assetId: im.asset_id,
          url: im.url,
          kind: 'image',
          mimeType: im.mime_type ?? 'image/png',
          width: im.width,
          height: im.height,
          label: im.label,
        }))
      }
    }

    const fallbackKind: 'image' | 'video' | 'audio' =
      task.category === 'video' ? 'video' : task.category === 'audio' ? 'audio' : 'image'
    return (task.result_urls ?? []).map(u => ({
      url: u,
      kind: fallbackKind,
    }))
  }

  private pruneCacheLru(idx: { entries: LocalMediaEntry[] }, maxMb: number): void {
    const maxBytes = Math.max(64, maxMb) * 1024 * 1024
    let total = idx.entries.reduce((sum, e) => sum + (e.sizeBytes || 0), 0)
    if (total <= maxBytes) return

    const sortedOldest = idx.entries
      .slice()
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
    const dropIds = new Set<string>()
    for (const item of sortedOldest) {
      if (total <= maxBytes) break
      try {
        if (existsSync(item.localPath)) rmSync(item.localPath, { force: true })
      } catch {
        // ignore
      }
      total -= item.sizeBytes || 0
      dropIds.add(item.id)
    }
    idx.entries = idx.entries.filter(e => !dropIds.has(e.id))
  }
}

export function decodeRasterImage(bytes: Buffer): { width: number; height: number; data: Buffer } {
  // PNG magic: 89 50 4E 47
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const png = PNG.sync.read(bytes)
    return { width: png.width, height: png.height, data: png.data }
  }
  // JPEG magic: FF D8
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    const decoded = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true })
    return { width: decoded.width, height: decoded.height, data: Buffer.from(decoded.data) }
  }
  throw new Error('仅支持 PNG 或 JPEG 格式的图片拼接（请使用 png/jpeg 输出格式）。')
}

export function resizeRgbaBilinear(
  src: Buffer,
  srcW: number,
  srcH: number,
  dstW: number,
): { width: number; height: number; data: Buffer } {
  if (srcW === dstW) {
    return { width: srcW, height: srcH, data: src }
  }
  const dstH = Math.max(1, Math.round((srcH * dstW) / srcW))
  const dst = Buffer.alloc(dstW * dstH * 4)
  const xRatio = srcW / dstW
  const yRatio = srcH / dstH

  for (let y = 0; y < dstH; y++) {
    const sy = y * yRatio
    const y0 = Math.floor(sy)
    const y1 = Math.min(srcH - 1, y0 + 1)
    const wy = sy - y0

    for (let x = 0; x < dstW; x++) {
      const sx = x * xRatio
      const x0 = Math.floor(sx)
      const x1 = Math.min(srcW - 1, x0 + 1)
      const wx = sx - x0

      const i00 = (y0 * srcW + x0) * 4
      const i10 = (y0 * srcW + x1) * 4
      const i01 = (y1 * srcW + x0) * 4
      const i11 = (y1 * srcW + x1) * 4
      const o = (y * dstW + x) * 4

      for (let c = 0; c < 4; c++) {
        const top = src[i00 + c] * (1 - wx) + src[i10 + c] * wx
        const bot = src[i01 + c] * (1 - wx) + src[i11 + c] * wx
        dst[o + c] = Math.round(top * (1 - wy) + bot * wy)
      }
    }
  }
  return { width: dstW, height: dstH, data: dst }
}

export function revealInOsFileManager(filePath: string): void {
  const abs = resolve(filePath)
  if (!existsSync(abs)) throw new Error('文件不存在。')
  const spec =
    process.platform === 'darwin'
      ? { cmd: 'open', args: ['-R', abs] }
      : process.platform === 'win32'
        ? { cmd: 'explorer.exe', args: ['/select,', abs] }
        : { cmd: 'xdg-open', args: [dirname(abs)] }
  const child = spawn(spec.cmd, spec.args, { detached: true, stdio: 'ignore' })
  child.on('error', () => {
    // ignore
  })
  child.unref()
}
