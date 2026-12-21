import type { Context } from '@deepseek-ai/cordis'
import { LlmError, type LlmModelBadge } from '@deepseek-ai/dsh-llm'
import {
  catalogModelInfo,
  registerDeepSeekProvider,
  resolveAdapterOptions,
  type DeepSeekCatalogModel,
  type DeepSeekConnectionOptions,
  type DeepSeekRequestAuth,
} from '@deepseek-ai/dsh-llm-deepseek'
import type {} from '@deepseek-ai/dsh-llm-pi-ai'
import type { PiAiProviderRegistration } from '@deepseek-ai/dsh-llm-pi-ai'
import type {} from '@picoco/dsh-account'
import {
  PICOCO_CREDENTIAL_REF,
  sanitizePublicText,
  type PicocoAccountState,
} from '@picoco/dsh-account'

export const name = 'picoco-llm'
export const inject = ['llm', 'picocoAccount']

export const PICOCO_DEEPSEEK_PROVIDER = 'picoco-deepseek'
export const PICOCO_OPENAI_PROVIDER = 'picoco-openai'
export const PICOCO_RESPONSES_PROVIDER = 'picoco-responses'
export const PICOCO_ANTHROPIC_PROVIDER = 'picoco-anthropic'

export interface RemoteModelItem {
  id: string
  display_name?: string
  short_label?: string
  description?: string
  badge?: string
  is_special_offer?: boolean
  feature_tags?: string[]
  supported_endpoint_types?: string[]
  chat_capabilities?: {
    preferredProtocol?: string
    supportsVision?: boolean
    supportsThinking?: boolean
    maxContextTokens?: number
  } | null
}

export interface ClassifiedModelGroups {
  deepseek: Array<{ model: DeepSeekCatalogModel; badge?: LlmModelBadge; isSpecialOffer: boolean }>
  openaiChat: RemoteModelItem[]
  openaiResponses: RemoteModelItem[]
  anthropic: RemoteModelItem[]
}

const FALLBACK_DEEPSEEK_MODELS: Array<{ model: DeepSeekCatalogModel; badge?: LlmModelBadge; isSpecialOffer: boolean }> = [
  {
    model: {
      id: 'deepseek-v4.1-flash',
      name: 'DeepSeek V4.1 Flash',
      description: '超快推理与识图（8折特惠）',
      contextWindow: 1_000_000,
      inputModalities: ['text', 'image'],
    },
    badge: { text: '8折', tone: 'success' },
    isSpecialOffer: true,
  },
  {
    model: {
      id: 'deepseek-v4-pro',
      name: 'DeepSeek V4 Pro',
      description: '强推理旗舰模型（8折特惠）',
      contextWindow: 1_000_000,
      inputModalities: ['text'],
    },
    badge: { text: '8折', tone: 'success' },
    isSpecialOffer: true,
  },
]

export function classifyRemoteModels(items: readonly RemoteModelItem[]): ClassifiedModelGroups {
  const deepseek: ClassifiedModelGroups['deepseek'] = []
  const openaiChat: RemoteModelItem[] = []
  const openaiResponses: RemoteModelItem[] = []
  const anthropic: RemoteModelItem[] = []

  const sorted = [...items].sort((a, b) => {
    if (a.id === 'deepseek-v4.1-flash') return -1
    if (b.id === 'deepseek-v4.1-flash') return 1
    const aDs = a.id.toLowerCase().startsWith('deepseek') ? 0 : 1
    const bDs = b.id.toLowerCase().startsWith('deepseek') ? 0 : 1
    return aDs - bDs
  })

  for (const raw of sorted) {
    const id = raw.id?.trim()
    if (!id) continue
    const caps = raw.chat_capabilities ?? {}
    const pref = (caps.preferredProtocol ?? '').trim().toLowerCase()
    const endpoints = raw.supported_endpoint_types ?? []
    const lowerId = id.toLowerCase()
    const cleanName = sanitizePublicText(raw.display_name || raw.short_label || id) || id
    const cleanDesc = sanitizePublicText(raw.description)
    const cleanBadge = sanitizePublicText(raw.badge)
    const isDiscount = raw.is_special_offer === true || cleanBadge.includes('8折') || cleanBadge.includes('特价')

    const isDeepSeekAnthropic =
      pref === 'deepseek_anthropic' ||
      (lowerId.startsWith('deepseek') && endpoints.some(e => e.includes('/anthropic/v1/messages')))

    if (isDeepSeekAnthropic) {
      const supportsVision = caps.supportsVision !== false && !lowerId.includes('pro')
      deepseek.push({
        model: {
          id,
          name: cleanName,
          ...(cleanDesc ? { description: cleanDesc } : {}),
          contextWindow: typeof caps.maxContextTokens === 'number' && caps.maxContextTokens > 0 ? caps.maxContextTokens : 1_000_000,
          inputModalities: supportsVision ? ['text', 'image'] : ['text'],
        },
        ...(isDiscount ? { badge: { text: '8折', tone: 'success' as const } } : cleanBadge ? { badge: { text: cleanBadge, tone: 'info' as const } } : {}),
        isSpecialOffer: raw.is_special_offer === true,
      })
    } else if (pref === 'openai_responses') {
      openaiResponses.push({ ...raw, display_name: cleanName, description: cleanDesc, badge: cleanBadge })
    } else if (pref === 'anthropic_messages') {
      anthropic.push({ ...raw, display_name: cleanName, description: cleanDesc, badge: cleanBadge })
    } else {
      openaiChat.push({ ...raw, display_name: cleanName, description: cleanDesc, badge: cleanBadge })
    }
  }

  return { deepseek, openaiChat, openaiResponses, anthropic }
}

function toPiAiModels(items: readonly RemoteModelItem[]) {
  return items.map((m) => {
    const caps = m.chat_capabilities ?? {}
    const supportsVision = caps.supportsVision === true
    const contextWindow = typeof caps.maxContextTokens === 'number' && caps.maxContextTokens > 0
      ? caps.maxContextTokens
      : 1_000_000
    return {
      id: m.id,
      name: sanitizePublicText(m.display_name || m.short_label || m.id) || m.id,
      contextWindow,
      maxTokens: 32_768,
      input: supportsVision ? (['text', 'image'] as const) : (['text'] as const),
      reasoning: caps.supportsThinking === true,
    }
  })
}

export function apply(ctx: Context): void {
  const account = ctx.picocoAccount
  const baseDefaults = resolveAdapterOptions({})

  let deepseekEntries = [...FALLBACK_DEEPSEEK_MODELS]
  let groups: ClassifiedModelGroups = {
    deepseek: deepseekEntries,
    openaiChat: [],
    openaiResponses: [],
    anthropic: [],
  }
  let lastFetchAt = 0
  let fetchInFlight: Promise<void> | null = null
  let lastAuthSignature = ''
  let refreshTimer: NodeJS.Timeout | undefined
  const piAiRegs = new Map<string, PiAiProviderRegistration>()

  const buildDeepSeekConnection = (): DeepSeekConnectionOptions => ({
    ...baseDefaults,
    // DeepSeekAdapter appends `/messages` via messagesApiRoot(baseURL), so this hits `<origin>/anthropic/v1/messages`.
    baseURL: `${account.getBaseUrl()}/anthropic/v1`,
    models: deepseekEntries.map(e => e.model),
  })

  const syncPiAiRoutes = (): void => {
    const piAi = ctx.get('piAiProviders')
    if (!piAi) return
    const baseUrl = account.getBaseUrl()
    const specs: Array<{ id: string; displayName: string; api: 'openai-completions' | 'openai-responses' | 'anthropic-messages'; url: string; models: RemoteModelItem[] }> = [
      { id: PICOCO_OPENAI_PROVIDER, displayName: '皮可 AI（OpenAI 兼容）', api: 'openai-completions', url: `${baseUrl}/v1`, models: groups.openaiChat },
      { id: PICOCO_RESPONSES_PROVIDER, displayName: '皮可 AI（Responses）', api: 'openai-responses', url: `${baseUrl}/v1`, models: groups.openaiResponses },
      { id: PICOCO_ANTHROPIC_PROVIDER, displayName: '皮可 AI（Anthropic）', api: 'anthropic-messages', url: baseUrl, models: groups.anthropic },
    ]

    for (const spec of specs) {
      const existing = piAiRegs.get(spec.id)
      if (spec.models.length === 0) {
        if (existing) {
          try { existing() } catch { /* ignore */ }
          piAiRegs.delete(spec.id)
        }
        continue
      }
      const profile = {
        displayName: spec.displayName,
        apiKeyEnv: PICOCO_CREDENTIAL_REF,
        api: spec.api,
        baseURL: spec.url,
        models: toPiAiModels(spec.models).map(m => ({
          ...m,
          input: [...m.input],
        })),
      }
      try {
        if (existing) existing.replace(profile as never)
        else piAiRegs.set(spec.id, piAi.register(spec.id, profile as never))
      } catch {
        // leave previous route intact if validation fails
      }
    }
  }

  const refreshCatalog = async (force = false): Promise<void> => {
    if (fetchInFlight) return fetchInFlight
    const now = Date.now()
    if (!force && now - lastFetchAt < 5 * 60_000) return

    const apiKey = await account.getApiKey()
    if (!apiKey) return

    fetchInFlight = (async () => {
      try {
        const locale = account.getSiteRegion() === 'global' ? 'en' : 'zh-CN'
        const resp = await fetch(
          `${account.getBaseUrl()}/v1/models?category=chat&expand=all&locale=${encodeURIComponent(locale)}`,
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              Accept: 'application/json',
              'Accept-Language': locale,
            },
            signal: AbortSignal.timeout(15_000),
          },
        )
        if (!resp.ok) return
        const json = await resp.json() as { data?: RemoteModelItem[] }
        const classified = classifyRemoteModels(json.data ?? [])
        groups = classified
        if (classified.deepseek.length > 0) {
          deepseekEntries = classified.deepseek
        }
        lastFetchAt = Date.now()
        syncPiAiRoutes()
        ctx.emit('llm/models-updated', PICOCO_DEEPSEEK_PROVIDER)
        if (classified.openaiChat.length > 0) ctx.emit('llm/models-updated', PICOCO_OPENAI_PROVIDER)
        if (classified.openaiResponses.length > 0) ctx.emit('llm/models-updated', PICOCO_RESPONSES_PROVIDER)
        if (classified.anthropic.length > 0) ctx.emit('llm/models-updated', PICOCO_ANTHROPIC_PROVIDER)
      } catch {
        // keep cached or fallback entries on transient failure
      } finally {
        fetchInFlight = null
      }
    })()

    return fetchInFlight
  }

  const resolveAuth = async (): Promise<DeepSeekRequestAuth | undefined> => {
    const apiKey = await account.getApiKey()
    if (!apiKey) return undefined
    return {
      headers: {
        authorization: `Bearer ${apiKey}`,
        'x-api-key': apiKey,
      },
      onRequestError: async (error) => {
        if (error instanceof LlmError && error.failure.status === 401) {
          return new LlmError('皮可 AI 登录授权已失效，请在「设置 → 皮可 AI 账号」重新一键登录。', 'INVALID_CREDENTIAL', {
            ...error.failure,
            cause: error,
          })
        }
        return error
      },
    }
  }

  const missingCredential = () => new LlmError(
    '请先点击「一键登录皮可 AI」以激活 8 折 DeepSeek 及全站开放文本模型。',
    'MISSING_CREDENTIAL',
  )

  const directory = ctx.llm.registerConfigurableProviders([
    {
      provider: PICOCO_DEEPSEEK_PROVIDER,
      displayName: '皮可 AI · DeepSeek 8折',
      settingsNs: name,
      settingsPath: [],
    },
  ])

  registerDeepSeekProvider<DeepSeekConnectionOptions>(ctx, PICOCO_DEEPSEEK_PROVIDER, {
    providerName: '皮可 AI · DeepSeek 8折',
    options: buildDeepSeekConnection,
    connect: async () => {
      await refreshCatalog(false)
      return buildDeepSeekConnection()
    },
    resolveAuth,
    missingCredential,
    discoverModels: async (provider) => {
      await refreshCatalog(false)
      return deepseekEntries.map(entry => catalogModelInfo(provider, entry.model, entry.badge))
    },
  })

  const handleAccountChange = (state: PicocoAccountState) => {
    const sig = `${state.authorized ? '1' : '0'}|${state.siteRegion}|${state.baseUrl}`
    if (sig === lastAuthSignature) return
    lastAuthSignature = sig
    if (state.authorized) {
      void refreshCatalog(true)
    } else {
      deepseekEntries = [...FALLBACK_DEEPSEEK_MODELS]
      groups = { deepseek: deepseekEntries, openaiChat: [], openaiResponses: [], anthropic: [] }
      lastFetchAt = 0
      syncPiAiRoutes()
      ctx.emit('llm/models-updated', PICOCO_DEEPSEEK_PROVIDER)
    }
  }

  ctx.effect(() => {
    const unsub = account.subscribe(handleAccountChange)
    handleAccountChange(account.getState())
    refreshTimer = setInterval(() => {
      if (account.isAuthorized()) void refreshCatalog(true)
    }, 10 * 60_000)
    refreshTimer.unref?.()
    return () => {
      unsub()
      directory()
      if (refreshTimer) clearInterval(refreshTimer)
      for (const dispose of piAiRegs.values()) {
        try { dispose() } catch { /* ignore */ }
      }
      piAiRegs.clear()
    }
  }, 'picoco-llm: catalog sync')
}
