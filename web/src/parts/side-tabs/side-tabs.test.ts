import { expect, test } from 'vitest'
import { leftOf, type Draft, type Drafting } from '../drafts.ts'
import {
  addQuoteToDraft,
  composeWithQuotes,
  formatCodeQuote,
  mayHoldPasswords,
  parseCodeQuotes,
  quoteLabel,
  readQuotesDraft,
  removeSentQuotesFromDraft,
} from './code-quote.ts'
import { resolveChangesIssue } from './code-tabs.tsx'
import { companyOfChat } from './live-chat-sidebar.tsx'
import {
  activeRunningCount,
  FINISHED_FOLD_AFTER,
  partitionRunning,
  formatDuration,
  stripControlChars,
  type Running,
} from './running.ts'
import {
  closeTab,
  defaultSidebarState,
  openTab,
  parseSidebarState,
  reopenClosedTab,
  reorderTab,
  toggleSidebar,
} from './state.ts'

function makeDrafts(initial: Record<string, string> = {}): () => Drafting {
  let drafts: Record<string, Draft> = Object.fromEntries(
    Object.entries(initial).map(([key, text]) => [key, { from: '', text }]),
  )
  return () => ({
    drafts,
    write(name, text) { drafts = { ...drafts, [name]: { from: drafts[name]?.from ?? '', text } } },
    putAway(name, sent) {
      const left = leftOf(name, drafts[name], sent)
      if (left) drafts = { ...drafts, [name]: left }
      else this.throwAway(name)
    },
    throwAway(name) { drafts = Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== name)) },
  })
}

test('code quotes use fences longer than embedded backticks, round-trip cleanly, and keep typed words + newer quotes intact', () => {
  const draft = makeDrafts({ comment: 'Please check this lock.' })
  const codeWithTicks = '```rust\nlet x = "`tick`";\n```'
  const first = addQuoteToDraft(draft(), {
    issue: 'TST-14',
    path: 'crates/core/src/claims.rs',
    from: 41,
    to: 46,
    code: codeWithTicks,
  })
  const writing = draft()
  // Typed message draft is completely untouched.
  expect(writing.drafts['comment']?.text).toBe('Please check this lock.')
  expect(quoteLabel(first)).toBe('claims.rs, lines 41 to 46')

  // Fence must be longer than the triple-backtick run inside `codeWithTicks`.
  const formatted = formatCodeQuote(first)
  expect(formatted).toContain('````rust\n')
  expect(formatted.endsWith('\n````')).toBe(true)

  const composed = composeWithQuotes(readQuotesDraft(writing), 'Please check this lock.')
  const parsed = parseCodeQuotes(composed)
  expect(parsed.quotes).toEqual([
    { path: 'crates/core/src/claims.rs', from: 41, to: 46, code: codeWithTicks },
  ])
  expect(parsed.rest).toBe('Please check this lock.')

  // Queue another quote while the first message is in flight: sending removes ONLY the first.
  const second = addQuoteToDraft(writing, {
    issue: 'TST-14',
    path: 'crates/core/src/store.rs',
    from: 10,
    to: 10,
    code: 'let rows = 1;',
  })
  expect(quoteLabel(second)).toBe('store.rs, line 10')
  removeSentQuotesFromDraft(writing, [first])
  expect(readQuotesDraft(draft()).map((item) => item.key)).toEqual([second.key])
})

test('password/secret file guard flags sensitive files and snippets, and identifies company model destinations', () => {
  expect(mayHoldPasswords('.env', 'PORT=3000')).toBe(true)
  expect(mayHoldPasswords('config/.env.production', 'DEBUG=0')).toBe(true)
  expect(mayHoldPasswords('keys/id_ed25519', 'opaque')).toBe(true)
  expect(mayHoldPasswords('secrets/credentials.json', '{}')).toBe(true)
  expect(mayHoldPasswords('notes.txt', '-----BEGIN PRIVATE KEY-----\nabc')).toBe(true)
  expect(mayHoldPasswords('notes.txt', 'api_key = "supersecretvalue123"')).toBe(true)
  expect(mayHoldPasswords('plain.txt', 'hello', true)).toBe(true)

  // Normal source code is not flagged falsely.
  expect(mayHoldPasswords('crates/core/src/claims.rs', 'pub fn claim(issue: IssueId) -> Result<()> { Ok(()) }')).toBe(false)

  // External companies are named for the dialog; local Mac models return undefined.
  expect(companyOfChat({ account: { program: 'claude', account: null } })).toBe('Anthropic')
  expect(companyOfChat({ account: { program: 'codex', account: 1 } })).toBe('OpenAI')
  expect(companyOfChat({ mac: { model: 1 } })).toBeUndefined()
  expect(companyOfChat({ mac: { model: 1 } }, { is: 'at_company', company: 'OpenRouter' })).toBe('OpenRouter')
  expect(companyOfChat({ mac: { model: 1 } }, { is: 'shut_in' })).toBeUndefined()
})

test('resolveChangesIssue follows an agent unless pinned, and never shows an issue the user cannot see', () => {
  const visible = new Set(['TST-1', 'TST-2'])

  // Unpinned agent tab follows the agent to TST-2.
  expect(resolveChangesIssue({
    context: { mode: 'agent', agentName: 'agent-a', currentIssueId: 'TST-2' },
    tabIssue: 'TST-1',
    pinned: false,
    visibleIds: visible,
  })).toBe('TST-2')

  // Pinned tab ("Keep on TST-1") stays on TST-1 even after the agent moves to TST-2.
  expect(resolveChangesIssue({
    context: { mode: 'agent', agentName: 'agent-a', currentIssueId: 'TST-2' },
    tabIssue: 'TST-1',
    pinned: true,
    visibleIds: visible,
  })).toBe('TST-1')

  // An inaccessible issue (not in visibleIds) is never shown, even if pinned or requested directly.
  expect(resolveChangesIssue({
    context: { mode: 'issue', issueId: 'SECRET-9' },
    tabIssue: 'SECRET-9',
    pinned: true,
    visibleIds: visible,
  })).toBeUndefined()
})

test('sidebar state persists, reorders, closes, reopens closed tabs, and strips disabled tasks on load', () => {
  let state = defaultSidebarState({ open: false, width: 420 })
  expect(state.open).toBe(false)

  state = openTab(state, { kind: 'changes', issue: 'TST-14' })
  state = openTab(state, { kind: 'diff', issue: 'TST-14', path: 'crates/core/src/claims.rs', lines: { from: 41, to: 46 } })
  expect(state.open).toBe(true)
  expect(state.tabs.map((tab) => tab.kind)).toEqual(['overview', 'changes', 'diff'])

  // Re-opening the same diff updates line range instead of duplicating the tab.
  state = openTab(state, { kind: 'diff', issue: 'TST-14', path: 'crates/core/src/claims.rs', lines: { from: 50, to: 52 } })
  expect(state.tabs).toHaveLength(3)
  expect(state.tabs[2]).toMatchObject({ kind: 'diff', lines: { from: 50, to: 52 } })

  // Reorder moves tab cleanly.
  state = reorderTab(state, 2, 0)
  expect(state.tabs[0]?.kind).toBe('diff')

  // Close + reopen restores the closed tab.
  const firstId = state.tabs[0]?.id ?? ''
  const closedOne = closeTab(state, firstId)
  expect(closedOne.closed?.kind).toBe('diff')
  const reopened = reopenClosedTab(closedOne.state, closedOne.closed ? [closedOne.closed] : [])
  expect(reopened.state.tabs.some((tab) => tab.kind === 'diff')).toBe(true)

  // Closing the last tab hides the sidebar; toggling open again restores Overview.
  let one = defaultSidebarState({ open: true })
  one = closeTab(one, one.tabs[0]?.id ?? '').state
  expect(one.open).toBe(false)
  expect(one.tabs).toHaveLength(0)
  one = toggleSidebar(one, true)
  expect(one.open).toBe(true)
  expect(one.tabs[0]?.kind).toBe('overview')

  // Serialization strips unsupported `tasks` tabs when allowTasks is false.
  const withTasks = openTab(state, { kind: 'tasks' })
  const restored = parseSidebarState(JSON.stringify(withTasks), false)
  expect(restored?.tabs.some((tab) => tab.kind === 'tasks')).toBe(false)
})

test('background tasks use server times, fold old finished tasks after 5 minutes, and strip control chars', () => {
  expect(formatDuration(74_000)).toBe('1 min 14 sec')

  const now = 1_700_000_000_000
  const base: Omit<Running, 'id' | 'kind' | 'state' | 'since'> = {
    again: null,
    what: 'task',
    model: null,
    by: 'process',
    under: null,
    port: null,
    last: null,
    tokens: null,
    stops: 'here',
  }
  const lines: Running[] = [
    { ...base, id: 'h-active', kind: 'helper', state: 'works', since: now - 30_000 },
    { ...base, id: 'h-recent-done', kind: 'helper', state: 'done', since: now - 600_000 },
    { ...base, id: 'h-old-done', kind: 'helper', state: 'done', since: now - FINISHED_FOLD_AFTER - 10 },
    { ...base, id: 'c-active', kind: 'command', state: 'asks_you', since: now - 20_000 },
  ]
  expect(activeRunningCount({ since: now - 900_000, lines, tells: 'helpers_and_commands' })).toBe(2)

  const parts = partitionRunning(lines, now, { 'h-old-done': { finishedAt: now - FINISHED_FOLD_AFTER } })
  expect(parts.helpers.map((item) => item.id)).toEqual(['h-active', 'h-recent-done'])
  expect(parts.commands.map((item) => item.id)).toEqual(['c-active'])
  expect(parts.finished.map((item) => item.id)).toEqual(['h-old-done'])

  expect(stripControlChars('\u001b[32mready\u001b[0m in 10ms\u0007\nline 2')).toBe('ready in 10ms\nline 2')
})
