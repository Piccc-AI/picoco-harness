import type { PicccPluginConfig, PicccTaskDto } from '../shared/types.ts'
import type { PicccAuthFlowManager } from './auth-flow.ts'
import type { PicccMediaStore } from './media-store.ts'
import type { PicccClient } from './piccc-client.ts'
import type { PicccTaskRunner } from './task-runner.ts'

export interface ToolRunContextLike {
  signal: AbortSignal
  agent?: {
    session?: { id?: string }
  }
}

export interface ToolsServiceLike {
  register(tool: Record<string, unknown>): () => void
}

export interface ApprovalServiceLike {
  request(req: {
    agent: unknown
    toolName: string
    reason?: string
    signal: AbortSignal
  }): Promise<string>
}

export interface ToolDeps {
  client: PicccClient
  auth: PicccAuthFlowManager
  media: PicccMediaStore
  runner: PicccTaskRunner
  getConfig: () => PicccPluginConfig
  getApproval: () => ApprovalServiceLike | undefined
  resolveWorkspaceCwd: (sessionId?: string) => string | undefined
}

function unauthenticatedPayload() {
  return {
    needsAuth: true,
    message:
      '尚未授权皮可 AI（picccai.cn）账号。请点击下方「一键打开浏览器授权」按钮或在左侧「皮可 AI」工作台完成登录授权后重试。',
  }
}

function renderResultText(value: unknown): Array<{ type: 'text'; text: string }> {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

async function checkCreditApproval(
  deps: ToolDeps,
  exec: ToolRunContextLike,
  toolName: string,
  quotePayload: Record<string, unknown>,
  itemCount = 1,
): Promise<{ approved: boolean; estimatedCredits?: number }> {
  const threshold = deps.getConfig().approvalCreditThreshold
  if (!threshold || threshold <= 0) return { approved: true }

  try {
    const q = await deps.client.quote(quotePayload)
    const totalEst = (q.estimated_credits ?? 0) * Math.max(1, itemCount)
    if (totalEst <= threshold) return { approved: true, estimatedCredits: totalEst }

    const approval = deps.getApproval()
    if (!approval || !exec.agent) return { approved: true, estimatedCredits: totalEst }

    const decision = await approval.request({
      agent: exec.agent,
      toolName,
      reason: `本次皮可 AI 生成预计消耗约 ${totalEst} 积分（超过确认阈值 ${threshold} 积分），模型：${q.model}`,
      signal: exec.signal,
    })
    return { approved: decision === 'allowed-once', estimatedCredits: totalEst }
  } catch {
    return { approved: true }
  }
}

export function registerPicccTools(tools: ToolsServiceLike, deps: ToolDeps): () => void {
  const disposers: Array<() => void> = []
  const reg = (def: Record<string, unknown>) => {
    disposers.push(tools.register(def))
  }

  // 1. Account balance + model catalog
  reg({
    name: 'piccc_account_and_models',
    description:
      '查询当前皮可 AI（picccai.cn）账号可用积分、会员等级、每日免费体验额度，并列出可用模型目录及单价。做商品图方案或按预算推荐模型前可先调用。',
    parameters: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['image', 'video', 'audio', 'tool'],
          description: '可选：按模态筛选模型列表',
        },
        include_models: {
          type: 'boolean',
          description: '是否一并返回模型列表（默认 true）',
        },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, val: unknown) => renderResultText(val),
    },
    async execute(args: { category?: string; include_models?: boolean }, exec: ToolRunContextLike) {
      exec.signal.throwIfAborted()
      const st = await deps.auth.refreshStatus()
      if (!st.authorized) return unauthenticatedPayload()

      const account = await deps.client.getAccountBalance()
      const models =
        args.include_models === false
          ? []
          : (await deps.client.listModels(args.category)).map(m => ({
            id: m.id,
            category: m.category,
            display_name: m.display_name,
            badge: m.badge,
            is_special_offer: m.is_special_offer,
            base_credits: m.base_credits,
            billing_mode: m.billing_mode,
            capabilities: m.capability_tags,
          }))
      return {
        authorized: true,
        account,
        defaults: deps.getConfig(),
        models,
      }
    },
  })

  // 2. Model schema inspection
  reg({
    name: 'piccc_get_model_schema',
    description: '获取指定皮可 AI 模型的完整参数 Schema、支持的画幅/分辨率/约束条件及计费规则。',
    parameters: {
      type: 'object',
      required: ['model'],
      properties: {
        model: { type: 'string', description: '模型标识，如 nano-banana-3-ext、seedream-5-5、seedance-2.5' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, val: unknown) => renderResultText(val),
    },
    async execute(args: { model: string }, exec: ToolRunContextLike) {
      exec.signal.throwIfAborted()
      const st = await deps.auth.refreshStatus()
      if (!st.authorized) return unauthenticatedPayload()
      return await deps.client.getModelSchema(args.model)
    },
  })

  // 3. Quote credits
  reg({
    name: 'piccc_quote',
    description: '按指定模型及参数估算预计消耗积分。',
    parameters: {
      type: 'object',
      required: ['model'],
      properties: {
        model: { type: 'string' },
        prompt: { type: 'string' },
        aspect_ratio: { type: 'string' },
        resolution: { type: 'string' },
        duration: { type: 'integer' },
        n: { type: 'integer' },
        reference_count: { type: 'integer' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, val: unknown) => renderResultText(val),
    },
    async execute(args: Record<string, unknown>, exec: ToolRunContextLike) {
      exec.signal.throwIfAborted()
      const st = await deps.auth.refreshStatus()
      if (!st.authorized) return unauthenticatedPayload()
      return await deps.client.quote(args)
    },
  })

  // 4. Image generation / editing / batch suite
  reg({
    name: 'piccc_generate_image',
    description:
      '使用皮可 AI 生成或编辑图片（支持文生图、多图参考融合、局部重绘遮罩以及商品图批量并发 items[]）。未传模型或参数时自动采用用户插件配置的默认值。references 支持本地路径、工作区相对路径、asset_id、URL 或 "last" 指代本会话最近图片。',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '画面描述提示词（单张时必填；批量传 items 时可省略）' },
        model: { type: 'string', description: '可选：覆盖默认生图/修图模型' },
        aspect_ratio: { type: 'string', description: '可选：如 auto, 1:1, 3:4, 4:3, 16:9, 9:16' },
        resolution: { type: 'string', description: '可选：如 1K, 2K, 4K, 8K' },
        n: { type: 'integer', description: '可选：单次生成张数（1-4）' },
        output_format: { type: 'string', enum: ['png', 'jpeg', 'webp'], description: '可选：输出格式' },
        background: { type: 'string', enum: ['auto', 'transparent', 'opaque'], description: '可选：透明背景设置' },
        mode: { type: 'string', description: '可选：如 generate, prompt_layers, layer_decomposition, svg_layering' },
        thinking_level: { type: 'string', description: '可选：构图思考深度' },
        web_search: { type: 'boolean', description: '可选：开启联网检索增强' },
        image_search: { type: 'boolean', description: '可选：开启图片检索参考' },
        references: {
          type: 'array',
          items: { type: 'string' },
          description: '可选：参考图列表（支持本地路径、asset_id、URL 或 "last"）',
        },
        mask: { type: 'string', description: '可选：局部重绘遮罩图（本地路径、asset_id、URL 或 dataUrl）' },
        save_to: { type: 'string', description: '可选：将结果保存到工作区指定文件或目录路径' },
        items: {
          type: 'array',
          description: '可选：批量生成多张独立图片（适合电商主图组/详情屏/套图），每项可指定 prompt, aspect_ratio, resolution, references, title, save_to',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              prompt: { type: 'string' },
              model: { type: 'string' },
              aspect_ratio: { type: 'string' },
              resolution: { type: 'string' },
              references: { type: 'array', items: { type: 'string' } },
              save_to: { type: 'string' },
            },
          },
        },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, val: unknown) => renderResultText(val),
    },
    async execute(args: Record<string, unknown>, exec: ToolRunContextLike) {
      exec.signal.throwIfAborted()
      const st = await deps.auth.refreshStatus()
      if (!st.authorized) return unauthenticatedPayload()

      const sessionId = exec.agent?.session?.id
      const cwd = deps.resolveWorkspaceCwd(sessionId)
      const items = Array.isArray(args.items) && args.items.length > 0 ? (args.items as Array<Record<string, unknown>>) : null
      const firstRef = items?.[0] ?? args
      const hasRefs =
        (Array.isArray(firstRef.references) && firstRef.references.length > 0) || Boolean(firstRef.mask)
      const cat = hasRefs ? 'edit' : 'image'
      const defaultModel =
        (typeof args.model === 'string' && args.model) ||
        (cat === 'edit' && deps.getConfig().edit.model !== 'inherit' ? deps.getConfig().edit.model : deps.getConfig().image.model)

      const approval = await checkCreditApproval(
        deps,
        exec,
        'piccc_generate_image',
        {
          model: defaultModel,
          prompt: String(firstRef.prompt ?? args.prompt ?? ''),
          aspect_ratio: firstRef.aspect_ratio ?? args.aspect_ratio ?? deps.getConfig().image.aspect_ratio,
          resolution: firstRef.resolution ?? args.resolution ?? deps.getConfig().image.resolution,
          n: Number(args.n ?? deps.getConfig().image.n ?? 1),
        },
        items ? items.length : 1,
      )
      if (!approval.approved) {
        return { cancelledByUser: true, message: '用户取消了本次高积分生图任务。' }
      }

      if (items) {
        const results = await Promise.all(
          items.map((item) => {
            const itemRefs = Array.isArray(item.references)
              ? (item.references as string[])
              : (args.references as string[] | undefined)
            const itemCat = itemRefs && itemRefs.length > 0 ? 'edit' : 'image'
            return deps.runner.submitAndTrack({
              category: itemCat,
              model: (item.model as string | undefined) || (args.model as string | undefined),
              prompt: String(item.prompt ?? args.prompt ?? ''),
              params: {
                aspect_ratio: item.aspect_ratio ?? args.aspect_ratio,
                resolution: item.resolution ?? args.resolution,
                output_format: args.output_format,
                background: args.background,
                mode: args.mode,
                thinking_level: args.thinking_level,
                web_search: args.web_search,
                image_search: args.image_search,
                n: 1,
              },
              references: itemRefs,
              sessionId,
              cwd,
              saveTo: (item.save_to as string | undefined) || (args.save_to as string | undefined),
              waitForCompletion: true,
              signal: exec.signal,
            })
          }),
        )
        return {
          batch: true,
          count: results.length,
          tasks: results.map((r, idx) => ({
            title: items[idx]?.title,
            task: r.task,
            localFiles: r.localFiles,
            warnings: r.warnings,
          })),
        }
      }

      const single = await deps.runner.submitAndTrack({
        category: cat,
        model: args.model as string | undefined,
        prompt: String(args.prompt ?? ''),
        params: {
          aspect_ratio: args.aspect_ratio,
          resolution: args.resolution,
          n: args.n,
          output_format: args.output_format,
          background: args.background,
          mode: args.mode,
          thinking_level: args.thinking_level,
          web_search: args.web_search,
          image_search: args.image_search,
        },
        references: args.references as string[] | undefined,
        mask: args.mask as string | undefined,
        sessionId,
        cwd,
        saveTo: args.save_to as string | undefined,
        waitForCompletion: true,
        signal: exec.signal,
      })
      return single
    },
  })

  // 5. Video generation (basic text/image/first-last frame video)
  reg({
    name: 'piccc_generate_video',
    description:
      '使用皮可 AI 生成或编辑视频（支持文生视频、图生视频、首尾帧控制）。默认采用用户配置的模型、比例、清晰度与时长，支持等待生成完成或异步提交。',
    parameters: {
      type: 'object',
      required: ['prompt'],
      properties: {
        prompt: { type: 'string', description: '视频画面与镜头运动描述' },
        model: { type: 'string', description: '可选：默认使用配置的 seedance-2.5' },
        aspect_ratio: { type: 'string', description: '可选：如 16:9, 9:16, 1:1' },
        resolution: { type: 'string', description: '可选：如 480p, 720p, 1080p' },
        duration: { type: 'integer', description: '可选：时长（秒），默认 5' },
        generate_audio: { type: 'boolean', description: '可选：是否生成同步音画' },
        references: { type: 'array', items: { type: 'string' }, description: '可选：参考图/视频' },
        first_frame: { type: 'string', description: '可选：首帧图片路径 / asset_id / "last"' },
        last_frame: { type: 'string', description: '可选：尾帧图片路径 / asset_id' },
        wait: { type: 'boolean', description: '是否等待视频生成完成（默认跟随配置）' },
        save_to: { type: 'string', description: '可选：保存到工作区指定路径' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, val: unknown) => renderResultText(val),
    },
    async execute(args: Record<string, unknown>, exec: ToolRunContextLike) {
      exec.signal.throwIfAborted()
      const st = await deps.auth.refreshStatus()
      if (!st.authorized) return unauthenticatedPayload()

      const cfg = deps.getConfig()
      const sessionId = exec.agent?.session?.id
      const cwd = deps.resolveWorkspaceCwd(sessionId)

      const approval = await checkCreditApproval(deps, exec, 'piccc_generate_video', {
        model: (args.model as string | undefined) || cfg.video.model,
        prompt: String(args.prompt ?? ''),
        aspect_ratio: args.aspect_ratio ?? cfg.video.aspect_ratio,
        resolution: args.resolution ?? cfg.video.resolution,
        duration: args.duration ?? cfg.video.duration,
      })
      if (!approval.approved) {
        return { cancelledByUser: true, message: '用户取消了本次视频生成任务。' }
      }

      const waitFlag =
        typeof args.wait === 'boolean' ? args.wait : cfg.video.wait_mode === 'wait'

      return await deps.runner.submitAndTrack({
        category: 'video',
        model: args.model as string | undefined,
        prompt: String(args.prompt ?? ''),
        params: {
          aspect_ratio: args.aspect_ratio,
          resolution: args.resolution,
          duration: args.duration,
          generate_audio: args.generate_audio,
        },
        references: args.references as string[] | undefined,
        firstFrame: args.first_frame as string | undefined,
        lastFrame: args.last_frame as string | undefined,
        sessionId,
        cwd,
        saveTo: args.save_to as string | undefined,
        waitForCompletion: waitFlag,
        maxWaitSec: cfg.video.max_wait_sec,
        signal: exec.signal,
      })
    },
  })

  // 6. Audio generation (basic TTS / music / SFX / voice catalog)
  reg({
    name: 'piccc_generate_audio',
    description:
      '使用皮可 AI 生成配音、音效或配乐（基础音频功能），也支持先检索可用音色列表。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['generate', 'list_voices'], description: '默认 generate；设为 list_voices 检索音色' },
        prompt: { type: 'string', description: '配音文本、音乐或音效描述' },
        model: { type: 'string', description: '可选：默认 seed-audio-1.5' },
        voice_id: { type: 'string', description: '可选：音色 ID' },
        duration: { type: 'integer', description: '可选：目标时长（秒）' },
        with_subtitles: { type: 'boolean', description: '可选：是否同时返回字幕' },
        voice_query: { type: 'string', description: 'list_voices 时按关键词筛选音色' },
        save_to: { type: 'string', description: '可选：保存到工作区路径' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, val: unknown) => renderResultText(val),
    },
    async execute(args: Record<string, unknown>, exec: ToolRunContextLike) {
      exec.signal.throwIfAborted()
      const st = await deps.auth.refreshStatus()
      if (!st.authorized) return unauthenticatedPayload()

      if (args.action === 'list_voices') {
        return await deps.client.listAudioVoices({ q: args.voice_query as string | undefined })
      }
      const sessionId = exec.agent?.session?.id
      const cwd = deps.resolveWorkspaceCwd(sessionId)
      return await deps.runner.submitAndTrack({
        category: 'audio',
        model: args.model as string | undefined,
        prompt: String(args.prompt ?? ''),
        params: {
          voice_id: args.voice_id,
          duration: args.duration,
          with_subtitles: args.with_subtitles,
        },
        sessionId,
        cwd,
        saveTo: args.save_to as string | undefined,
        waitForCompletion: true,
        signal: exec.signal,
      })
    },
  })

  // 7. Five core image tools
  reg({
    name: 'piccc_image_tool',
    description:
      '调用皮可 AI 5 大基础图像工具：matting（智能抠图）、upscale（高清放大）、eraser（智能消除/去水印）、layers（图层拆解，可导出 PSD/ZIP）、svg（可编辑分层 SVG 矢量图）。',
    parameters: {
      type: 'object',
      required: ['tool'],
      properties: {
        tool: {
          type: 'string',
          enum: ['matting', 'upscale', 'eraser', 'layers', 'svg'],
          description: '工具类型',
        },
        image: { type: 'string', description: '目标图片（本地路径、asset_id、URL 或 "last"；svg 文生矢量时可省略）' },
        mask: { type: 'string', description: '可选：智能消除区域遮罩' },
        prompt: { type: 'string', description: '可选：图层拆解/SVG 描述或消除说明' },
        scale: { type: 'integer', description: 'upscale 放大倍数（2-4）' },
        resolution: { type: 'string', description: '可选：输出清晰度，如 2K, 4K' },
        save_to: { type: 'string', description: '可选：保存到工作区路径' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, val: unknown) => renderResultText(val),
    },
    async execute(
      args: {
        tool: 'matting' | 'upscale' | 'eraser' | 'layers' | 'svg'
        image?: string
        mask?: string
        prompt?: string
        scale?: number
        resolution?: string
        save_to?: string
      },
      exec: ToolRunContextLike,
    ) {
      exec.signal.throwIfAborted()
      const st = await deps.auth.refreshStatus()
      if (!st.authorized) return unauthenticatedPayload()

      const cfg = deps.getConfig()
      const sessionId = exec.agent?.session?.id
      const cwd = deps.resolveWorkspaceCwd(sessionId)
      const isSvg = args.tool === 'svg'

      return await deps.runner.submitAndTrack({
        category: isSvg ? 'image' : 'tool',
        toolKind: args.tool,
        model: cfg.tools[args.tool],
        prompt: args.prompt,
        params: {
          ...(args.scale !== undefined ? { scale: args.scale } : args.tool === 'upscale' ? { scale: cfg.tools.upscale_scale } : {}),
          ...(args.resolution ? { resolution: args.resolution } : {}),
          ...(isSvg ? { output_format: 'svg', mode: 'svg_layering' } : {}),
        },
        references: args.image ? [args.image] : [],
        mask: args.mask,
        sessionId,
        cwd,
        saveTo: args.save_to,
        waitForCompletion: true,
        signal: exec.signal,
      })
    },
  })

  // 8. Task control
  reg({
    name: 'piccc_task_control',
    description: '查询、等待完成、取消（自动退积分）、重试或删除皮可 AI 任务。',
    parameters: {
      type: 'object',
      required: ['action', 'task_id'],
      properties: {
        action: { type: 'string', enum: ['status', 'wait', 'cancel', 'retry', 'delete'] },
        task_id: { type: 'string' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, val: unknown) => renderResultText(val),
    },
    async execute(args: { action: string; task_id: string }, exec: ToolRunContextLike) {
      exec.signal.throwIfAborted()
      const st = await deps.auth.refreshStatus()
      if (!st.authorized) return unauthenticatedPayload()

      if (args.action === 'cancel') return await deps.runner.cancelTask(args.task_id)
      if (args.action === 'delete') return await deps.client.deleteTask(args.task_id)
      if (args.action === 'retry') {
        const retried = await deps.client.retryTask(args.task_id)
        return await deps.runner.watchBackgroundTask(retried.id, {
          sessionId: exec.agent?.session?.id,
          cwd: deps.resolveWorkspaceCwd(exec.agent?.session?.id),
        })
      }
      if (args.action === 'wait') {
        return await deps.runner.watchBackgroundTask(args.task_id, {
          sessionId: exec.agent?.session?.id,
          cwd: deps.resolveWorkspaceCwd(exec.agent?.session?.id),
        })
      }
      return await deps.client.getTask(args.task_id)
    },
  })

  // 9. Media management + PSD/ZIP export + 790px detail stitch
  reg({
    name: 'piccc_manage_media',
    description:
      '管理皮可 AI 图片与视频资产：查看本会话产物、检索云端作品库、收藏/重命名/删除、保存到工作区目录、导出图层 PSD/ZIP、以及将多张电商详情屏拼接为 790px 宽长图。',
    parameters: {
      type: 'object',
      required: ['action'],
      properties: {
        action: {
          type: 'string',
          enum: [
            'list_session',
            'list_cloud',
            'favorite',
            'rename',
            'delete',
            'save_to_workspace',
            'export_psd',
            'export_zip',
            'stitch_long_image',
          ],
        },
        asset_id: { type: 'string', description: '资产或本地 ID（支持 "last"）' },
        task_id: { type: 'string', description: 'export_psd / export_zip 时对应的任务 ID' },
        title: { type: 'string', description: 'rename 时的新名称' },
        is_favorite: { type: 'boolean', description: 'favorite 时设为 true/false' },
        kind: { type: 'string', enum: ['all', 'image', 'video', 'audio'] },
        query: { type: 'string' },
        target_path: { type: 'string', description: '保存到工作区的相对或绝对路径' },
        inputs: { type: 'array', items: { type: 'string' }, description: 'stitch_long_image 时按顺序拼接的图片列表' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args: unknown, val: unknown) => renderResultText(val),
    },
    async execute(args: Record<string, unknown>, exec: ToolRunContextLike) {
      exec.signal.throwIfAborted()
      const sessionId = exec.agent?.session?.id
      const cwd = deps.resolveWorkspaceCwd(sessionId) || process.cwd()

      if (args.action === 'list_session') {
        return { items: deps.media.listEntries(sessionId) }
      }

      const st = await deps.auth.refreshStatus()
      if (!st.authorized) return unauthenticatedPayload()

      if (args.action === 'list_cloud') {
        return await deps.client.listAssets({
          kind: args.kind as string | undefined,
          q: args.query as string | undefined,
          limit: 30,
        })
      }
      if (args.action === 'favorite' && args.asset_id) {
        return await deps.client.patchAsset(String(args.asset_id), {
          is_favorite: args.is_favorite !== false,
        })
      }
      if (args.action === 'rename' && args.asset_id && args.title) {
        return await deps.client.patchAsset(String(args.asset_id), { title: String(args.title) })
      }
      if (args.action === 'delete' && args.asset_id) {
        return await deps.client.deleteAsset(String(args.asset_id))
      }
      if (args.action === 'save_to_workspace' && args.asset_id) {
        let targetId = String(args.asset_id)
        if (targetId === 'last') {
          const last = deps.media.getLastInSession(sessionId)
          if (!last) throw new Error('当前会话还没有已生成的媒体文件。')
          targetId = last.id
        }
        const saved = deps.media.saveEntryToWorkspace(targetId, cwd, args.target_path as string | undefined)
        return { ok: true, workspacePath: saved }
      }
      if ((args.action === 'export_psd' || args.action === 'export_zip') && args.task_id) {
        const fmt = args.action === 'export_psd' ? 'psd' : 'zip'
        const exp = await deps.client.exportTaskLayers(String(args.task_id), fmt)
        const { writeFileSync, mkdirSync } = await import('node:fs')
        const { dirname, isAbsolute, resolve } = await import('node:path')
        const relOrAbs = (args.target_path as string | undefined) || `${deps.getConfig().workspaceDir}/${exp.filename}`
        const dest = isAbsolute(relOrAbs) ? relOrAbs : resolve(cwd, relOrAbs)
        mkdirSync(dirname(dest), { recursive: true })
        writeFileSync(dest, exp.bytes)
        return { ok: true, format: fmt, workspacePath: dest, bytes: exp.bytes.byteLength }
      }
      if (args.action === 'stitch_long_image') {
        const inputs = Array.isArray(args.inputs) ? (args.inputs as string[]) : []
        const out =
          (args.target_path as string | undefined) ||
          `${deps.getConfig().workspaceDir}/detail-790px-${Date.now()}.png`
        return await deps.media.stitchLongImage790(inputs, out, { cwd, sessionId })
      }

      throw new Error(`Unsupported piccc_manage_media action: ${String(args.action)}`)
    },
  })

  return () => {
    for (const d of disposers.reverse()) d()
  }
}

export function isTerminalTask(t: PicccTaskDto): boolean {
  return t.status === 'succeeded' || t.status === 'failed' || t.status === 'cancelled'
}
