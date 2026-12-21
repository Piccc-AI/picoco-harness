import type { PicocoAccountServiceApi } from '@picoco/dsh-account'
import { PicccAuthFlowManager } from './auth-flow.ts'
import { createCredentialStore, type CredentialsServiceLike } from './credentials.ts'
import { PicccEventsBus } from './events-bus.ts'
import { PicccMediaStore, type AttachmentStoreLike } from './media-store.ts'
import { PicccClient } from './piccc-client.ts'
import {
  registerPicccCommands,
  registerPicccSkill,
  registerPicccSystemPrompt,
  type CommandRuntimeLike,
  type SkillRegistryLike,
  type SystemPromptServiceLike,
} from './prompt.ts'
import { mountPicccRoutes, type WebServerServiceLike } from './routes.ts'
import { loadConfigFile } from './storage.ts'
import { PicccTaskRunner } from './task-runner.ts'
import {
  registerPicccTools,
  type ApprovalServiceLike,
  type ToolsServiceLike,
} from './tools.ts'

export const name = 'picoco-studio'
export const inject = ['webServer']

interface HostContextLike {
  webServer: WebServerServiceLike
  get(serviceName: string): unknown
  inject(services: string[], callback: (scoped: Record<string, unknown>) => void | (() => void)): void
  effect(callback: () => void | (() => void), label?: string): void
}

export function apply(ctx: HostContextLike): void {
  let config = loadConfigFile()
  const bus = new PicccEventsBus()
  const accountService = ctx.get('picocoAccount') as PicocoAccountServiceApi | undefined
  const creds = createCredentialStore(() => ctx.get('credentials') as CredentialsServiceLike | undefined)
  const client = new PicccClient(
    () => (accountService ? accountService.getApiKey() : creds.getApiKey()),
    accountService ? () => accountService.getBaseUrl() : undefined,
  )
  const auth = new PicccAuthFlowManager(client, creds, bus, accountService)
  const media = new PicccMediaStore(client, () => ctx.get('attachments') as AttachmentStoreLike | undefined)
  const runner = new PicccTaskRunner(client, media, bus, () => config)

  const resolveWorkspaceCwd = (sessionId?: string): string | undefined => {
    try {
      const sessions = ctx.get('sessions') as
        | { list?: { getSnapshot?: () => { current?: string; byId?: Record<string, { cwd?: string }> } } }
        | undefined
      const snap = sessions?.list?.getSnapshot?.()
      const targetId = sessionId || snap?.current
      if (targetId && snap?.byId?.[targetId]?.cwd) return snap.byId[targetId].cwd
      const workspaces = ctx.get('workspaces') as { current?: { cwd?: string } } | undefined
      return workspaces?.current?.cwd
    } catch {
      return undefined
    }
  }

  const getTrustedHosts = (): string[] => {
    const conn = ctx.get('connection') as { trustedHosts?: unknown } | undefined
    return Array.isArray(conn?.trustedHosts)
      ? conn.trustedHosts.filter((x): x is string => typeof x === 'string')
      : []
  }

  // Provide webServer port upfront for browser auto-approve notify_port
  auth.setNotifyPortResolver(() => ctx.webServer.port)

  // Initialize auth snapshot asynchronously on boot (picocoAccount initializes itself when mounted).
  if (!accountService) {
    void auth.initialize()
  }

  // Mount HTTP routes & SSE on DSH webServer
  ctx.effect(() => {
    const unmountRoutes = mountPicccRoutes(ctx.webServer, {
      client,
      auth,
      media,
      runner,
      bus,
      getConfig: () => config,
      setConfig: (next) => {
        config = next
      },
      getTrustedHosts,
      resolveWorkspaceCwd,
    })
    return () => {
      auth.dispose()
      unmountRoutes()
    }
  }, 'dsh-piccc: webServer routes')

  // Register Agent tools
  ctx.inject(['tools'], (tctx) => {
    const scoped = tctx as { tools: ToolsServiceLike; effect: HostContextLike['effect'] }
    scoped.effect(
      () =>
        registerPicccTools(scoped.tools, {
          client,
          auth,
          media,
          runner,
          getConfig: () => config,
          getApproval: () => ctx.get('userApproval') as ApprovalServiceLike | undefined,
          resolveWorkspaceCwd,
        }),
      'dsh-piccc: tools',
    )
  })

  // Register fused e-commerce product-image skill
  ctx.inject(['skills'], (sctx) => {
    const scoped = sctx as { skills: SkillRegistryLike; effect: HostContextLike['effect'] }
    scoped.effect(() => registerPicccSkill(scoped.skills), 'dsh-piccc: skill')
  })

  // Inject runtime defaults & session media context into system prompt
  ctx.inject(['systemPrompt'], (pctx) => {
    const scoped = pctx as { systemPrompt: SystemPromptServiceLike; effect: HostContextLike['effect'] }
    scoped.effect(
      () =>
        registerPicccSystemPrompt(scoped.systemPrompt, {
          auth,
          media,
          getConfig: () => config,
        }),
      'dsh-piccc: systemPrompt',
    )
  })

  // Register /piccc command
  ctx.inject(['commands'], (cctx) => {
    const scoped = cctx as { commands: CommandRuntimeLike; effect: HostContextLike['effect'] }
    scoped.effect(() => registerPicccCommands(scoped.commands, auth), 'dsh-piccc: commands')
  })
}
