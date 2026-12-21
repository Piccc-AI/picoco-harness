import { randomUUID } from 'node:crypto'
import type {
  LocalMediaEntry,
  PicccModelContract,
  PicccPluginConfig,
  PicccTaskDto,
} from '../shared/types.ts'
import {
  resolveEffectiveModel,
  resolveGenerationParams,
  type GenerationDefaultsCategory,
} from './defaults.ts'
import type { PicccEventsBus } from './events-bus.ts'
import type { PicccMediaStore } from './media-store.ts'
import type { PicccClient } from './piccc-client.ts'

export interface SubmitTaskRequest {
  category: GenerationDefaultsCategory
  toolKind?: 'matting' | 'upscale' | 'eraser' | 'layers' | 'svg'
  prompt?: string
  model?: string
  params?: Record<string, unknown>
  references?: string[]
  firstFrame?: string
  lastFrame?: string
  mask?: string
  sessionId?: string
  cwd?: string
  saveTo?: string
  parentAssetId?: string
  waitForCompletion?: boolean
  maxWaitSec?: number
  idempotencyKey?: string
  signal?: AbortSignal
}

export class PicccTaskRunner {
  private readonly client: PicccClient
  private readonly media: PicccMediaStore
  private readonly bus: PicccEventsBus
  private readonly getConfig: () => PicccPluginConfig
  private readonly activeTasks = new Map<string, PicccTaskDto>()

  constructor(
    client: PicccClient,
    media: PicccMediaStore,
    bus: PicccEventsBus,
    getConfig: () => PicccPluginConfig,
  ) {
    this.client = client
    this.media = media
    this.bus = bus
    this.getConfig = getConfig
  }

  getActiveTasks(): PicccTaskDto[] {
    return Array.from(this.activeTasks.values()).sort((a, b) =>
      a.created_at < b.created_at ? 1 : -1,
    )
  }

  private trackTask(task: PicccTaskDto): void {
    if (task.status === 'queued' || task.status === 'running') {
      this.activeTasks.set(task.id, task)
    } else {
      this.activeTasks.delete(task.id)
    }
    this.bus.emit({ type: 'task', payload: task })
  }

  async submitAndTrack(req: SubmitTaskRequest): Promise<{
    task: PicccTaskDto
    localFiles: LocalMediaEntry[]
    warnings: string[]
  }> {
    const config = this.getConfig()
    const catalog = await this.client.listModels().catch(() => [] as PicccModelContract[])
    const resolvedModelCode = resolveEffectiveModel(
      req.category,
      req.model,
      config,
      catalog,
      req.toolKind,
    )
    const contract =
      catalog.find(m => m.id.toLowerCase() === resolvedModelCode.toLowerCase()) ??
      (await this.client.getModelSchema(resolvedModelCode).catch(() => null))

    const { model, params, warnings } = resolveGenerationParams(
      req.category,
      { ...(req.params ?? {}), model: resolvedModelCode },
      config,
      contract,
    )

    const fileIds: string[] = []
    const imageUrls: string[] = []

    for (const ref of req.references ?? []) {
      if (!ref || !ref.trim()) continue
      const resolved = await this.media.resolveReference(ref, {
        sessionId: req.sessionId,
        cwd: req.cwd,
        purpose: 'reference',
      })
      if (resolved.fileId) fileIds.push(resolved.fileId)
      else if (resolved.url) imageUrls.push(resolved.url)
    }

    const body: Record<string, unknown> = {
      model,
      ...params,
    }
    if (req.prompt !== undefined && req.prompt.trim() !== '') {
      body.prompt = req.prompt.trim()
    }
    if (req.category === 'tool' && req.toolKind) {
      body.task_type = 'tool'
      body.tool_slug = req.toolKind
    }
    if (fileIds.length > 0) body.file_ids = fileIds
    if (imageUrls.length > 0) body.image_urls = imageUrls

    if (req.firstFrame) {
      const ff = await this.media.resolveReference(req.firstFrame, {
        sessionId: req.sessionId,
        cwd: req.cwd,
        purpose: 'reference',
      })
      if (ff.fileId) body.first_frame_file_id = ff.fileId
      else if (ff.url) body.first_frame_url = ff.url
    }

    if (req.lastFrame) {
      const lf = await this.media.resolveReference(req.lastFrame, {
        sessionId: req.sessionId,
        cwd: req.cwd,
        purpose: 'reference',
      })
      if (lf.fileId) body.last_frame_file_id = lf.fileId
      else if (lf.url) body.last_frame_url = lf.url
    }

    if (req.mask) {
      const mk = await this.media.resolveReference(req.mask, {
        sessionId: req.sessionId,
        cwd: req.cwd,
        purpose: 'mask',
      })
      if (mk.fileId) body.mask_file_id = mk.fileId
      else if (mk.url) body.mask_url = mk.url
    }

    // Request short sync wait on initial POST when waiting
    if (req.waitForCompletion !== false) {
      body.wait_seconds = req.category === 'video' ? 10 : 25
    }

    const endpoint =
      req.category === 'video'
        ? '/videos/generations'
        : req.category === 'audio'
          ? '/audio/generations'
          : '/generations'

    const idemKey = req.idempotencyKey || randomUUID()
    let task = await this.client.submitGeneration(body, idemKey, endpoint)
    this.trackTask(task)

    const isTerminal = (t: PicccTaskDto): boolean =>
      t.status === 'succeeded' || t.status === 'failed' || t.status === 'cancelled'

    if (req.waitForCompletion !== false && !isTerminal(task)) {
      const waitMs = Math.max(10_000, (req.maxWaitSec ?? (req.category === 'video' ? config.video.max_wait_sec : 180)) * 1000)
      task = await this.client.waitForTaskViaSse(
        task.id,
        prog => this.trackTask(prog),
        req.signal,
        waitMs,
      )
      this.trackTask(task)
    } else if (!isTerminal(task)) {
      // Background SSE tracking so Studio & Sidebar badge still stay live
      void this.watchBackgroundTask(task.id, {
        sessionId: req.sessionId,
        cwd: req.cwd,
        saveTo: req.saveTo,
        parentAssetId: req.parentAssetId,
      })
    }

    let localFiles: LocalMediaEntry[] = []
    if (task.status === 'succeeded') {
      localFiles = await this.media.ingestTaskOutputs(task, {
        sessionId: req.sessionId,
        cwd: req.cwd,
        config,
        saveTo: req.saveTo,
        parentAssetId: req.parentAssetId,
      })
      task = { ...task, local_files: localFiles }
      this.trackTask(task)
      this.bus.emit({ type: 'media', payload: { sessionId: req.sessionId, entries: localFiles } })
    }

    return { task, localFiles, warnings }
  }

  async watchBackgroundTask(
    taskId: string,
    opts: { sessionId?: string; cwd?: string; saveTo?: string; parentAssetId?: string } = {},
  ): Promise<PicccTaskDto> {
    const task = await this.client.waitForTaskViaSse(
      taskId,
      prog => this.trackTask(prog),
      undefined,
      360_000,
    )
    let enriched = task
    if (task.status === 'succeeded') {
      const localFiles = await this.media.ingestTaskOutputs(task, {
        sessionId: opts.sessionId,
        cwd: opts.cwd,
        config: this.getConfig(),
        saveTo: opts.saveTo,
        parentAssetId: opts.parentAssetId,
      })
      enriched = { ...task, local_files: localFiles }
      this.bus.emit({ type: 'media', payload: { sessionId: opts.sessionId, entries: localFiles } })
    }
    this.trackTask(enriched)
    return enriched
  }

  async cancelTask(taskId: string): Promise<{ id: string; status: string }> {
    const res = await this.client.cancelTask(taskId)
    const existing = this.activeTasks.get(taskId)
    if (existing) {
      this.trackTask({ ...existing, status: 'cancelled' })
    }
    return res
  }
}
