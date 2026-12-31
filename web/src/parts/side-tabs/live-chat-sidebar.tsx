import { lazy, Suspense, useMemo } from 'react'
import { keyRowOf } from '../../screens/keys/chat-keys.ts'
import { companyNameOf } from '../../screens/keys/money.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { RunsAt } from '../../screens/chats/not-in-wire.ts'
import { programs } from '../../screens/crew/words.ts'
import { SIDEBAR_DEFAULT_WIDTH, useSidebarState } from './state.ts'
import type { TalkSidebar } from './talk-sidebar.ts'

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
  const controller = useSidebarState(
    `chat-${String(chatId)}`,
    { open: false, width: SIDEBAR_DEFAULT_WIDTH },
  )
  const activeChangesIssue = useMemo(() => {
    const active = controller.state.tabs.find((tab) => tab.id === controller.state.active)
    if (active?.kind === 'changes' && active.issue) return active.issue
    if (active?.kind === 'diff') return active.issue
    const firstChanges = controller.state.tabs.find((tab) => tab.kind === 'changes' && tab.issue)
    if (firstChanges?.kind === 'changes') return firstChanges.issue
    const firstDiff = controller.state.tabs.find((tab) => tab.kind === 'diff')
    return firstDiff?.kind === 'diff' ? firstDiff.issue : undefined
  }, [controller.state.tabs, controller.state.active])

  return {
    controller,
    defaultWidth: SIDEBAR_DEFAULT_WIDTH,
    isActiveSurface,
    supportsTasks: false,
    quoteIssue: activeChangesIssue,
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
