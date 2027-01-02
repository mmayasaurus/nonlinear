import { usePaneSize } from '../panes/active.ts'
import { lazy, Suspense, useState } from 'react'
import { keyRowOf } from '../../screens/keys/chat-keys.ts'
import { companyNameOf } from '../../screens/keys/money.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { RunsAt } from '../../screens/chats/not-in-wire.ts'
import { programs } from '../../screens/crew/words.ts'
import { SIDEBAR_DEFAULT_WIDTH, useSidebarState } from './state.ts'
import { useStore } from '../../store/hooks.tsx'
import { checkQuoteWith, type TalkSidebar } from './talk-sidebar.ts'

const LiveChangesTab = lazy(() => import('./code-tabs.tsx').then(({ LiveChangesTab }) => ({ default: LiveChangesTab })))
const LiveDiffTab = lazy(() => import('./code-tabs.tsx').then(({ LiveDiffTab }) => ({ default: LiveDiffTab })))
const LiveFileTab = lazy(() => import('./file-tab.tsx').then(({ LiveFileTab }) => ({ default: LiveFileTab })))

/** Company name that receives messages in a chat, or `undefined` when it stays on the user's own Mac/computer. */
export function companyOfChat(place: ChatPlace, runs?: RunsAt, keys?: CompanyKeys): string | undefined {
  if (runs?.is === 'at_company') return runs.company
  if ('key' in place) {
    const row = keyRowOf(place, keys)
    return row ? companyNameOf(row.settings.company, keys?.companies ?? []) : 'the API provider'
  }
  if (runs !== undefined) return undefined
  if ('account' in place) return programs[place.account.program].maker
  return undefined
}

/** Store-backed sidebar configuration for a live `Chat` screen. New chats begin with the sidebar closed. */
export function useLiveChatSidebar(chatId: number, isActiveSurface: boolean): TalkSidebar {
  const store = useStore()
  const saved = useSidebarState(
    `chat-${String(chatId)}`,
    { open: false, width: SIDEBAR_DEFAULT_WIDTH },
  )
  // Fold before the talk would have to share its last 320 pixels. A deliberate
  // press can still show the panel over the talk. Resizing never writes a preference.
  const pane = usePaneSize()
  const narrow = !!pane && pane.width < 600
  const [shown, show] = useState(false)
  if (!narrow && shown) show(false)
  const controller = narrow ? {
    ...saved,
    state: { ...saved.state, open: shown && saved.state.open },
    toggle: (next = !shown) => {
      show(next)
      if (next && !saved.state.open) saved.toggle(true)
    },
    open: (tab: Parameters<typeof saved.open>[0]) => { show(true); saved.open(tab) },
    reopen: () => { show(true); saved.reopen() },
  } : saved
  return {
    controller,
    checkQuote: checkQuoteWith(store),
    defaultWidth: SIDEBAR_DEFAULT_WIDTH,
    isActiveSurface,
    supportsTasks: false,
    renderTab: (tab, { onQuote, onOpenOwnTab, defaultOverview }) => {
      switch (tab.kind) {
        case 'overview':
          return defaultOverview
        case 'changes':
          return (
            <Suspense fallback={<p className="sfile-loading">Loading changes…</p>}>
              <LiveChangesTab
                tab={tab}
                context={{ mode: 'pick' }}
                onUpdateTab={(patch) => { controller.update(tab.id, patch) }}
                onOpenOwnTab={onOpenOwnTab}
                onQuote={onQuote}
              />
            </Suspense>
          )
        case 'diff':
          return (
            <Suspense fallback={<p className="sfile-loading">Loading changes…</p>}>
              <LiveDiffTab tab={tab} onQuote={onQuote} />
            </Suspense>
          )
        case 'file':
          return (
            <Suspense fallback={<p className="sfile-loading">Loading file…</p>}>
              <LiveFileTab
                issueId={tab.issue}
                fileId={tab.fileId}
                fileName={tab.name}
                version={tab.version}
              />
            </Suspense>
          )
        case 'tasks':
          // A model chat has neither a crew member nor an issue.
          return null
      }
    },
  }
}
