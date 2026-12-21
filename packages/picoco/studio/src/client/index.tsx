import { PICCC_MAIN_PANEL_ID, PICCC_RIGHT_TAB_ID } from '../shared/config-schema.ts'
import {
  refreshPicccState,
  setOpenStudioHandler,
  setSendToChatHandler,
  startPicccEventsStream,
  usePicccStore,
} from './api.ts'
import { PicccToolCard } from './chat/PicccToolCard.tsx'
import { RightMediaPane, TurnTailPicccStrip } from './chat/TurnTailAndRightPane.tsx'
import { PicccLogoIcon } from './icons.tsx'
import { PicccOverlays } from './overlay/MediaOverlays.tsx'
import { installPicccStyles } from './styles.ts'
import { PicccStudioPage } from './studio/PicccStudioPage.tsx'
import { SettingsPanel } from './studio/SettingsPanel.tsx'

export const name = 'picoco-studio'
export const inject = ['slots']

const TOOL_NAMES = [
  'piccc_account_and_models',
  'piccc_get_model_schema',
  'piccc_quote',
  'piccc_generate_image',
  'piccc_generate_video',
  'piccc_generate_audio',
  'piccc_image_tool',
  'piccc_task_control',
  'piccc_manage_media',
]

function SidebarPicccIcon({ size = 18 }: { size?: number }) {
  return <PicccLogoIcon size={size} />
}

function SidebarPicccBadge() {
  const { activeTasks } = usePicccStore()
  if (activeTasks.length === 0) return null
  return <span className="pcc-sidebar-badge">{activeTasks.length}</span>
}

function PluginDetailOpenAction({
  subject,
  onOpen,
}: {
  subject?: { kind?: string; pkg?: { name?: string }; row?: { moduleName?: string } }
  onOpen: () => void
}) {
  if (subject?.kind !== 'bundle' && subject?.kind !== 'row') return null
  const pkgName = subject.pkg?.name
  const modName = subject.row?.moduleName
  if (
    pkgName !== '@picoco/dsh-studio' &&
    pkgName !== 'dsh-piccc' &&
    modName !== '@picoco/dsh-studio' &&
    modName !== 'dsh-piccc'
  ) {
    return null
  }
  return (
    <button type="button" className="pcc-btn pcc-btn-sm pcc-btn-primary" onClick={onOpen}>
      打开皮可 AI 工作台
    </button>
  )
}

function BundleConfigCard({ view }: { view?: string }) {
  if (view === 'summary') return null
  return (
    <div style={{ padding: '8px 0' }}>
      <SettingsPanel compact />
    </div>
  )
}

interface ClientSlotsLike {
  inject(name: string, fn: () => (() => void) | Generator<() => void, void, unknown>): () => void
  register(meta: Record<string, unknown>, comp: (props: Record<string, unknown>) => unknown): () => void
}
interface LayoutServiceLike {
  selectPanel(id: string): void
}
interface SidebarRightTabsLike {
  register(def: { id: string; kind: string; title: () => string }): () => void
}
interface ScopedClientContextLike {
  slots?: ClientSlotsLike
  layout?: LayoutServiceLike
  sidebarRightTabs?: SidebarRightTabsLike
  effect?: (fn: () => () => void, label?: string) => void
}
interface StudioClientContextLike {
  slots?: ClientSlotsLike
  sidebarRightTabs?: SidebarRightTabsLike
  get?(name: string): unknown
  inject?(services: string[], callback: (scoped: ScopedClientContextLike) => unknown): void
  effect?(fn: () => () => void, label?: string): void
}

export function apply(ctx: StudioClientContextLike): void {
  const disposers: Array<() => void> = []
  disposers.push(installPicccStyles())
  disposers.push(startPicccEventsStream())
  void refreshPicccState()

  // Wire "send to active chat composer draft"
  setSendToChatHandler((text: string) => {
    try {
      const sessions = ctx.get?.('sessions')
      const conv = ctx.get?.('conversation')
      const curSessionId = sessions?.list?.getSnapshot?.()?.current
      if (!curSessionId || !conv) return false
      const actx = sessions.scope?.(curSessionId)
      if (!actx) return false
      const input = conv.input?.for?.(actx)
      if (!input) return false
      const prev = input.state?.getSnapshot?.()?.draft ?? ''
      input.setDraft(prev.trim() === '' ? text : `${prev}\n${text}`)
      return true
    } catch {
      return false
    }
  })
  disposers.push(() => setSendToChatHandler(null))

  const slots = ctx.slots
  if (slots) {
    // 1. Global overlays (Lightbox + Mask editor + Toast)
    disposers.push(
      slots.inject('shell.overlay', () =>
        slots.register({ name: 'shell.overlay', id: 'piccc-overlays', order: 55 }, () => <PicccOverlays />),
      ),
    )

    // 2. Settings sections (both legacy settings.section & 0.1.7+ plugins.bundle.config)
    disposers.push(
      slots.inject('settings.section', () =>
        slots.register(
          { name: 'settings.section', id: 'dsh-piccc', order: 45, label: () => '皮可 AI' },
          () => <SettingsPanel />,
        ),
      ),
    )
    disposers.push(
      slots.inject('plugins.bundle.config', () =>
        slots.register(
          { name: 'plugins.bundle.config', key: '@picoco/dsh-studio' },
          (ownerProps: { view?: string } = {}) => <BundleConfigCard view={ownerProps.view} />,
        ),
      ),
    )

    // 3. Tool cards in conversation for all 9 piccc_* tools
    disposers.push(
      slots.inject('tool.call.toolview', function* () {
        for (const toolName of TOOL_NAMES) {
          yield slots.register(
            { name: 'tool.call.toolview', key: toolName },
            (owner: Record<string, unknown>) => <PicccToolCard {...owner} toolName={toolName} />,
          )
        }
      }),
    )

    // 4. Turn-tail media chips
    disposers.push(
      slots.inject('conversation.chat.turnTail', () =>
        slots.register(
          {
            name: 'conversation.chat.turnTail',
            id: 'piccc-turn-strip',
            order: 25,
            registrant: 'dsh-piccc',
            inject: (sessionId: string) => ({ sessionId }),
          },
          (props: { sessionId?: string }) => <TurnTailPicccStrip sessionId={props.sessionId} />,
        ),
      ),
    )
  }

  // 5. Left sidebar nav + main studio panel (guarded on layout service)
  if (typeof ctx.inject === 'function') {
    ctx.inject(['layout'], (lctx) => {
      const lSlots = lctx.slots
      const layout = lctx.layout
      if (!lSlots || !layout) return

      const mountLayoutSlots = () => {
        setOpenStudioHandler(() => {
          try {
            layout.selectPanel(PICCC_MAIN_PANEL_ID)
          } catch {
            // ignore if panel not ready
          }
        })

        const stopMain = lSlots.inject('main', () =>
          lSlots.register({ name: 'main', key: PICCC_MAIN_PANEL_ID }, () => <PicccStudioPage />),
        )
        const stopSidebar = lSlots.inject('sidebar.panellist', () =>
          lSlots.register(
            {
              name: 'sidebar.panellist',
              id: PICCC_MAIN_PANEL_ID,
              order: 15,
              label: '皮可 AI',
            },
            SidebarPicccIcon,
          ),
        )
        const stopTrailing = lSlots.inject('sidebar.panellist.trailing', () =>
          lSlots.register(
            {
              name: 'sidebar.panellist.trailing',
              id: PICCC_MAIN_PANEL_ID,
              order: 15,
            },
            SidebarPicccBadge,
          ),
        )
        const stopActions = lSlots.inject('plugins.detail.actions', () =>
          lSlots.register(
            {
              name: 'plugins.detail.actions',
              id: 'dsh-piccc-open',
              order: 20,
              inject: () => ({
                onOpen: () => layout.selectPanel(PICCC_MAIN_PANEL_ID),
              }),
            },
            PluginDetailOpenAction,
          ),
        )

        return () => {
          setOpenStudioHandler(null)
          stopActions()
          stopTrailing()
          stopSidebar()
          stopMain()
        }
      }

      if (typeof lctx.effect === 'function') {
        lctx.effect(mountLayoutSlots, 'dsh-piccc: layout slots')
        return
      }
      return mountLayoutSlots()
    })

    // 6. Optional right sidebar session media pane
    ctx.inject(['sidebarRightTabs', 'slots'], (rctx) => {
      const rightTabs = rctx.sidebarRightTabs
      const rSlots = rctx.slots
      if (!rightTabs || !rSlots) return
      const mountRight = () => {
        const stopType = rightTabs.register({
          id: PICCC_RIGHT_TAB_ID,
          kind: PICCC_RIGHT_TAB_ID,
          title: () => '皮可媒体',
        })
        const stopSlot = rSlots.inject('sidebar.right.pane.tab', () =>
          rSlots.register({ name: 'sidebar.right.pane.tab', key: PICCC_RIGHT_TAB_ID }, RightMediaPane),
        )
        return () => {
          stopSlot()
          stopType()
        }
      }
      if (typeof rctx.effect === 'function') {
        rctx.effect(mountRight, 'dsh-piccc: right tab')
        return
      }
      return mountRight()
    })
  } else if (ctx.sidebarRightTabs && slots) {
    disposers.push(
      ctx.sidebarRightTabs.register({
        id: PICCC_RIGHT_TAB_ID,
        kind: PICCC_RIGHT_TAB_ID,
        title: () => '皮可媒体',
      }),
    )
    disposers.push(
      slots.inject('sidebar.right.pane.tab', () =>
        slots.register({ name: 'sidebar.right.pane.tab', key: PICCC_RIGHT_TAB_ID }, RightMediaPane),
      ),
    )
  }

  ctx.effect?.(() => () => {
    for (const d of disposers.reverse()) d()
  }, 'dsh-piccc: client teardown')
}
