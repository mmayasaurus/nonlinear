import { Refused } from '../../store/carrier.ts'
import type { Store } from '../../store/store.ts'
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
  checkQuote?: (quote: ParsedCodeQuote) => Promise<string | null>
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

export type OpenQuote = (quote: ParsedCodeQuote, changed?: (result: { now: string | null } | { failed: true }) => void) => void

/** Only live sidebars can check a file. The gallery opens its own example. */
export function checkQuoteWith(store: Store) {
  return ({ issue, folder, path, was, side = 'now', against = 'start' }: ParsedCodeQuote) => {
    if (!issue || !folder) return Promise.resolve(null)
    const id = store.calledNow(issue)
    return store.call({ window: { code_file: { id, folder, path, was: was ?? null, against, anyway: false } } }).then(
      (file) => file.kind === 'text' || file.kind === 'generated' ? file[side]?.replace(/\r\n?/g, '\n') ?? null : null,
      (why: unknown) => {
        // The server refuses a missing file or closed work folder with a bad request.
        if (why instanceof Refused && [400, 403, 404].includes(why.status)) return null
        throw why
      },
    )
  }
}

export function openQuoteIn({ controller, checkQuote }: TalkSidebar): OpenQuote {
  return (quote, changed) => {
    const { issue, folder, path, from, to, side, against } = quote
    if (!issue || !folder) return
    const open = (at = from) => {
      controller.open({ kind: 'diff', issue, folder, path, against, lines: at > 0 ? { from: at, to: at + (to - from), side } : undefined })
    }
    if (!checkQuote || !changed) {
      open()
      return
    }
    checkQuote(quote).then((text) => {
      if (text === null) {
        changed({ now: null })
        return
      }
      const lines = from ? text.split('\n').slice(from - 1, to).join('\n') : text.replace(/\n$/, '')
      if (lines === quote.code) {
        open()
        return
      }
      if (from && quote.code.trim()) {
        // Include the line breaks so a match inside a longer line never counts.
        const file = '\n' + text + (text.endsWith('\n') ? '' : '\n')
        const block = `\n${quote.code}\n`
        const at = file.indexOf(block)
        if (at >= 0 && at === file.lastIndexOf(block)) {
          open(file.slice(0, at).split('\n').length)
          return
        }
      }
      changed({ now: lines })
    }, () => { changed({ failed: true }) })
  }
}
