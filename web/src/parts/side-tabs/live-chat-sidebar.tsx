import { lazy, Suspense, useMemo } from 'react'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { RunsAt } from '../../screens/chats/not-in-wire.ts'
import { programs } from '../../screens/crew/words.ts'
import { activeRunningCount, serverRunningNow } from './running.ts'
import { SIDEBAR_DEFAULT_WIDTH, useSidebarState } from './state.ts'
import type { TalkSidebar } from './talk-sidebar.ts'
import { TasksView } from './tasks.tsx'

const LiveChangesTab = lazy(() => import('./code-tabs.tsx').then(({ LiveChangesTab }) => ({ default: LiveChangesTab })))
const LiveDiffTab = lazy(() => import('./code-tabs.tsx').then(({ LiveDiffTab }) => ({ default: LiveDiffTab })))
const LiveFileTab = lazy(() => import('./file-tab.tsx').then(({ LiveFileTab }) => ({ default: LiveFileTab })))

/** Company name that receives messages in a chat, or `undefined` when it stays on the user's own Mac/computer. */
export function companyOfChat(place: ChatPlace, runs?: RunsAt): string | undefined {
  if (runs?.is === 'at_company') return runs.company
  if (runs !== undefined) return undefined
  if ('account' in place) return programs[place.account.program].maker
  return undefined
}

/** Store-backed sidebar configuration for a live `Chat` screen. New chats begin with the sidebar closed. */
export function useLiveChatSidebar(
  chatId: number,
  options: {
    place: ChatPlace
    runs?: RunsAt | undefined
    isActiveSurface?: boolean | undefined
  },
): TalkSidebar {
  const running = serverRunningNow(undefined)
  const controller = useSidebarState(
    `chat-${String(chatId)}`,
    { open: false, width: SIDEBAR_DEFAULT_WIDTH },
    running.supported,
  )
  const company = companyOfChat(options.place, options.runs)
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
    isActiveSurface: options.isActiveSurface,
    supportsTasks: running.supported,
    runningCount: activeRunningCount(running.data),
    quoteIssue: activeChangesIssue,
    company,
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
          return (
            <TasksView
              source={running}
              agentName="the assistant"
              selectedId={tab.selected}
              onSelectId={(selected) => {
                controller.update(tab.id, (current) => (current.kind === 'tasks' ? { ...current, selected } : current))
              }}
            />
          )
      }
    },
  }
}
