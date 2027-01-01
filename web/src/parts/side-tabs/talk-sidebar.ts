import type { ReactNode } from 'react'
import type { CodeChange } from '../../wire/CodeChange.ts'
import type { ParsedCodeQuote } from './code-quote.ts'
import type { SidebarQuotePayload } from './code-tabs.tsx'
import type { SideTab } from './kinds.ts'
import type { SidebarController } from './state.ts'
import type { AvailableFile } from './tabs.tsx'

export interface SidebarTabHelpers {
  onQuote: (payload: SidebarQuotePayload) => void
  onOpenOwnTab: (issue: string, folder: string, change: CodeChange) => void
  /** Default overview content provided by the room or chat itself. */
  defaultOverview: ReactNode
}

/** Shared sidebar configuration passed into `Room` and `Chat`. */
export interface TalkSidebar {
  controller: SidebarController
  defaultWidth?: number | undefined
  /** Whether this chat/room owns global sidebar shortcuts (`⌥⌘B`, `⇧⌘T`) when focus is elsewhere. */
  isActiveSurface?: boolean | undefined
  /** Whether background tasks can be opened in "+" and shown in Overview. */
  supportsTasks: boolean
  /** Count of running tasks shown on the sidebar toggle button. */
  runningCount?: number | undefined
  /** Attached files offered in the "+" menu. */
  availableFiles?: readonly AvailableFile[] | undefined
  /** External company name when chatting with a company's model, shown in the password-file warning. */
  company?: string | undefined
  /** Renders the currently active sidebar tab. Inactive tabs are never called. */
  renderTab: (tab: SideTab, helpers: SidebarTabHelpers) => ReactNode
}

export function openQuoteIn({ controller }: TalkSidebar) {
  return ({ issue, folder, path, from, to }: ParsedCodeQuote) => {
    if (!issue || !folder) return
    controller.open({ kind: 'diff', issue, folder, path, lines: from > 0 ? { from, to } : undefined })
  }
}
