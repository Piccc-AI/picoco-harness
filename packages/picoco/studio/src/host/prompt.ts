import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PicccPluginConfig } from '../shared/types.ts'
import type { PicccAuthFlowManager } from './auth-flow.ts'
import type { PicccMediaStore } from './media-store.ts'

export interface SkillRegistryLike {
  register(skill: {
    name: string
    description: string
    content?: string
    whenToUse?: string
    invocation?: { modelInvocable?: boolean; userInvocable?: boolean }
  }): () => void
}

export interface SystemPromptServiceLike {
  context(ctxContribution: {
    name: string
    order: number
    interpolate?: boolean
    text: (params: { agent?: { session?: { id?: string } } }) => string
  }): () => void
}

export interface CommandRuntimeLike {
  register(def: {
    name: string
    description: string
    input?: { hint: string; attachments?: boolean }
    handler: (args: { raw?: string }) => Promise<{ kind: 'success'; text?: string } | { kind: 'error'; text: string }>
  }): () => void
}

function loadBundledSkillMarkdown(): string {
  const here = dirname(fileURLToPath(import.meta.url))
  const candidates = [
    join(here, '..', 'skills', 'piccc-product-image', 'SKILL.md'),
    join(here, '..', '..', 'skills', 'piccc-product-image', 'SKILL.md'),
  ]
  for (const p of candidates) {
    try {
      const raw = readFileSync(p, 'utf8')
      // Strip YAML frontmatter for runtime skill content
      const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/.exec(raw)
      return m ? m[1].trim() : raw.trim()
    } catch {
      // try next
    }
  }
  return '皮可 AI 电商商品图融合技能：先分析商品实物并查积分定模型（默认 Seedream 5.5，积分紧推 GPT Image 2.6 Ext），合并确认后引用原图一次出图，支持 790px 长图拼接导出。'
}

export function registerPicccSkill(skills: SkillRegistryLike): () => void {
  const content = loadBundledSkillMarkdown()
  return skills.register({
    name: 'piccc-product-image',
    description:
      '皮可 AI 商品图融合技能（产品精修、规范白底图、高点击主图、详情页分屏与灵活套图 1 白底+1~8主图+1~8详情，支持 790px 长图拼接导出）。当用户发送商品实拍图或要求做电商图、主图、白底图、详情页、产品精修时调用。',
    whenToUse: '用户上传商品图片或请求制作电商主图、白底图、详情页、产品精修或全套商品套图时使用。',
    content,
    invocation: {
      modelInvocable: true,
      userInvocable: true,
    },
  })
}

export function registerPicccSystemPrompt(
  systemPrompt: SystemPromptServiceLike,
  deps: {
    auth: PicccAuthFlowManager
    media: PicccMediaStore
    getConfig: () => PicccPluginConfig
  },
): () => void {
  return systemPrompt.context({
    name: 'piccc-multimodal-context',
    order: 650,
    interpolate: false,
    text: ({ agent }) => {
      const st = deps.auth.getStatusSnapshot()
      const cfg = deps.getConfig()
      const sessionId = agent?.session?.id
      const recent = deps.media.listEntries(sessionId).slice(0, 6)

      const lines: string[] = [
        '## 皮可 AI（picccai.cn）多模态插件状态',
        st.authorized
          ? `- 授权状态：已连接国内站（可用积分：${st.account?.available_credits ?? '未知'}，会员：${st.account?.tier?.name ?? '普通'}）`
          : '- 授权状态：尚未授权。如用户需要生图/修图/生视频/生音频，可直接调用对应工具或引导用户在左侧「皮可 AI」打开浏览器一键授权。',
        `- 当前默认模型配置：生图=${cfg.image.model}（${cfg.image.resolution}，${cfg.image.aspect_ratio}），修图=${cfg.edit.model === 'inherit' ? cfg.image.model : cfg.edit.model}，视频=${cfg.video.model}（${cfg.video.resolution}，${cfg.video.duration}s），音频=${cfg.audio.model}，商品图技能=${cfg.productSkill.model}。`,
        '- 可用基础图像工具（piccc_image_tool）：智能抠图(matting)、高清放大(upscale)、智能消除(eraser)、图层拆解(layers)、可编辑SVG(svg)。',
        '- 电商商品图（精修/白底/主图/详情/套图）请优先遵循 `piccc-product-image` 技能工作流。',
      ]

      if (recent.length > 0) {
        lines.push('- 当前会话最近生成/引用的皮可媒体（可直接用 "last" 或 assetId/localId 引用）：')
        for (const item of recent) {
          lines.push(
            `  - [${item.kind}] id=${item.assetId || item.id} | path=${item.workspacePath || item.localPath} | model=${item.modelCode || '-'}`,
          )
        }
      }
      return lines.join('\n')
    },
  })
}

export function registerPicccCommands(
  commands: CommandRuntimeLike,
  auth: PicccAuthFlowManager,
): () => void {
  const disposers: Array<() => void> = []
  disposers.push(
    commands.register({
      name: 'piccc',
      description: '查看皮可 AI 授权状态与积分，或启动浏览器一键授权',
      handler: async () => {
        const st = await auth.refreshStatus()
        if (!st.authorized) {
          const started = await auth.startBrowserAuth(true)
          return {
            kind: 'success',
            text: `已为您打开浏览器前往 picccai.cn 授权（授权码：${started.userCode}）。登录完成后将自动生效。`,
          }
        }
        return {
          kind: 'success',
          text: `皮可 AI 已连接（${st.account?.profile?.display_name ?? st.account?.user_id}），可用积分：${st.account?.available_credits ?? 0}。可在左侧「皮可 AI」工作台创作与管理作品。`,
        }
      },
    }),
  )
  return () => {
    for (const d of disposers.reverse()) d()
  }
}
