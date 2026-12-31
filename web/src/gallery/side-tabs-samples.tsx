import { Empty } from '../parts/empty.tsx'
import { formatCodeQuote } from '../parts/side-tabs/code-quote.ts'
import { GalleryChangesTab, GalleryDiffTab, type GalleryCodeData } from '../parts/side-tabs/code-tabs.tsx'
import { FileTabView } from '../parts/side-tabs/file-tab.tsx'
import type { SideTab } from '../parts/side-tabs/kinds.ts'
import { activeRunningCount, type RunningDetail, type RunningNow, type RunningSource } from '../parts/side-tabs/running.ts'
import { SIDEBAR_DEFAULT_WIDTH, type SidebarController, type SidebarState } from '../parts/side-tabs/state.ts'
import type { AvailableFile } from '../parts/side-tabs/tabs.tsx'
import type { TalkSidebar } from '../parts/side-tabs/talk-sidebar.ts'
import { TasksSummary, TasksView } from '../parts/side-tabs/tasks.tsx'
import { toast } from '../parts/toast.tsx'
import type { Line } from '../screens/rooms/made-of.ts'
import type { FileContent } from '../screens/usage-and-files.ts'
import type { CodeChange } from '../wire/CodeChange.ts'
import type { CodeFile } from '../wire/CodeFile.ts'
import type { CodeFolder } from '../wire/CodeFolder.ts'

// Shared sample data for the chat and room sidebar gallery states:
// overview, changes, file, tasks, many, empty. Uses only agent-a / agent-b / TST-* names.

const nowMs = Date.now()
const nowSec = Math.floor(nowMs / 1000)
const minMs = 60_000

const folder: CodeFolder = {
  n: '1',
  path: '/Users/owner/Projects/tracker/.worktrees/tst-14',
  crew: ['agent-a'],
}

const change = (path: string, how: CodeChange['how'], minsAgo: number | null, was: string | null = null): CodeChange => ({
  path,
  how,
  was,
  at: minsAgo === null ? null : nowMs - minsAgo * minMs,
})

const claimsBefore = [
  'use crate::store::Store;',
  '',
  ...Array.from({ length: 30 }, (_, i) => `// Existing rule ${String(i + 1)}`),
  '/// Gives an issue to an agent.',
  'pub fn claim(',
  '    store: &Store,',
  '    issue: IssueId,',
  '    agent: &Agent,',
  ') -> Result<Claim, Refused> {',
  '    let owner = store.owner_of(issue)?;',
  '    if owner.is_none() {',
  '        store.set_owner(issue, agent)?;',
  '        return Ok(Claim::new(issue, agent));',
  '    }',
  '    Err(Refused::AlreadyTaken)',
  '}',
  '',
].join('\n')

const claimsAfter = [
  'use crate::store::Store;',
  '',
  ...Array.from({ length: 30 }, (_, i) => `// Existing rule ${String(i + 1)}`),
  '/// Gives an issue to an agent. The first one wins.',
  'pub fn claim(',
  '    store: &Store,',
  '    issue: IssueId,',
  '    agent: &Agent,',
  ') -> Result<Claim, Refused> {',
  '    // One step: the database says who was first.',
  '    match store.take(issue, agent)? {',
  '        Taken::Yes(claim) => Ok(claim),',
  '        Taken::No(owner) => Err(Refused::HasIt {',
  '            who: owner.name,',
  '            since: owner.since,',
  '            free: store.next_free(agent)?,',
  '        }),',
  '    }',
  '}',
  '',
].join('\n')

const storeBefore = [
  '/// Writes down who has an issue.',
  'pub fn set_owner(&self, issue: IssueId, agent: &Agent) -> Result<()> {',
  '    self.db.execute("UPDATE issues SET owner = ?1 WHERE id = ?2", (agent.id, issue))?;',
  '    Ok(())',
  '}',
  '',
].join('\n')

const storeAfter = [
  '/// Writes down who has an issue in one atomic step.',
  'pub fn take(&self, issue: IssueId, agent: &Agent) -> Result<Taken> {',
  '    let rows = self.db.execute(',
  '        "INSERT OR IGNORE INTO claims VALUES (?1, ?2, ?3)",',
  '        (issue, agent.id, Time::now()),',
  '    )?;',
  '    if rows == 1 {',
  '        return Ok(Taken::Yes(Claim::new(issue, agent)));',
  '    }',
  '    Ok(Taken::No(self.owner_of(issue)?))',
  '}',
  '',
].join('\n')

const testAfter = [
  '#[test]',
  'fn two_agents_ask_at_once() {',
  '    let store = Store::in_memory();',
  '    let first = claim(&store, "TST-14", &agent_a);',
  '    let second = claim(&store, "TST-14", &agent_b);',
  '    assert!(first.is_ok());',
  '    assert!(matches!(second, Err(Refused::HasIt { .. })));',
  '}',
  '',
].join('\n')

const refusedAfter = [
  'export function Refused({ answer }: Props) {',
  '  return (',
  '    <Note>',
  '      <strong>{answer.who} has this issue.</strong>',
  '    </Note>',
  '  )',
  '}',
  '',
].join('\n')

const textFile = (before: string | null, now: string | null): CodeFile => ({
  kind: 'text',
  before,
  now,
  cut: false,
})

export const sampleCodeData: GalleryCodeData = {
  issueId: 'TST-14',
  folder,
  look: {
    branch: 'tst-14-claims',
    compared_with: 'Compared with main',
    files: [
      change('crates/core/src/claims.rs', 'changed', 1),
      change('crates/core/src/store.rs', 'changed', 3),
      change('crates/core/tests/two_at_once.rs', 'new', 5),
      change('web/src/parts/refused.tsx', 'changed', 9),
      change('.env', null, null),
    ],
    more: 0,
    at: nowMs,
    took_ms: 28,
  },
  files: {
    'crates/core/src/claims.rs': textFile(claimsBefore, claimsAfter),
    'crates/core/src/store.rs': textFile(storeBefore, storeAfter),
    'crates/core/tests/two_at_once.rs': textFile(null, testAfter),
    'web/src/parts/refused.tsx': textFile('export function Refused() { return null }\n', refusedAfter),
    '.env': { kind: 'hidden', before: null, now: null, cut: false },
  },
}

const sampleRunning: RunningNow = {
  since: nowSec - 900,
  tells: 'helpers_and_commands',
  lines: [
    {
      id: 'helper-callers',
      again: null,
      kind: 'helper',
      what: 'Check every caller of claim()',
      model: 'Haiku 5.5',
      since: nowSec - 74,
      state: 'works',
      by: { hook: { heard: nowSec - 2 } },
      under: 'crates/',
      port: null,
      last: 'Checking the two remaining callers in crates/server/tests/…',
      tokens: 18_400,
      stops: 'here',
    },
    {
      id: 'helper-stress',
      again: null,
      kind: 'helper',
      what: 'Try 200 claims at once in a test',
      model: 'Sonnet 5.6',
      since: nowSec - 38,
      state: 'asks_you',
      by: { hook: { heard: nowSec - 4 } },
      under: 'crates/core/tests',
      port: null,
      last: 'Waiting for permission to write temporary stress test',
      tokens: 9_200,
      stops: 'ask_the_agent',
    },
    {
      id: 'helper-logs',
      again: null,
      kind: 'own_model',
      what: 'Sum up the three lock logs',
      model: 'Local 80B',
      since: nowSec - 9,
      state: 'done',
      by: 'nonlinear',
      under: null,
      port: null,
      last: 'All three runs deadlocked on the old SELECT + UPDATE pair.',
      tokens: 4_100,
      stops: { no: { why: 'Already finished.' } },
    },
    {
      id: 'cmd-tests',
      again: null,
      kind: 'command',
      what: 'cargo test -p nonlinear-core',
      model: null,
      since: nowSec - 42,
      state: 'works',
      by: 'process',
      under: 'nonlinear/.worktrees/tst-14',
      port: null,
      last: '140 of 200 passed · round_140 ok',
      tokens: null,
      stops: 'here',
    },
    {
      id: 'cmd-vite',
      again: null,
      kind: 'command',
      what: 'vite --port 5173',
      model: null,
      since: nowSec - 862,
      state: 'works',
      by: 'process',
      under: 'nonlinear/.worktrees/tst-14',
      port: 5173,
      last: 'Local: http://localhost:5173/',
      tokens: null,
      stops: 'here',
    },
    // Three older finished tasks (over 5 minutes ago) that fold into "3 finished".
    {
      id: 'old-helper-1',
      again: null,
      kind: 'helper',
      what: 'Read existing migration constraints',
      model: 'Haiku 5.5',
      since: nowSec - 720,
      state: 'done',
      by: 'program',
      under: 'crates/core/src/migrations',
      port: null,
      last: 'No migration needed; claims table already has UNIQUE(issue_id).',
      tokens: 3_100,
      stops: { no: { why: 'Already finished.' } },
    },
    {
      id: 'old-helper-2',
      again: null,
      kind: 'helper',
      what: 'List error variants returned to non',
      model: 'Haiku 5.5',
      since: nowSec - 610,
      state: 'done',
      by: 'program',
      under: 'crates/wire',
      port: null,
      last: 'Mapped ClaimReply::Refused to exit code 2.',
      tokens: 2_800,
      stops: { no: { why: 'Already finished.' } },
    },
    {
      id: 'old-cmd-1',
      again: null,
      kind: 'command',
      what: 'cargo fmt --check',
      model: null,
      since: nowSec - 500,
      state: 'done',
      by: 'process',
      under: 'nonlinear/.worktrees/tst-14',
      port: null,
      last: 'Exited with status 0',
      tokens: null,
      stops: { no: { why: 'Already finished.' } },
    },
  ],
}

const sampleDetails: Readonly<Record<string, RunningDetail>> = {
  'helper-callers': {
    told: 'Search crates/ for every call to store.claim() and Refused::AlreadyTaken. List each file, its line number, and whether the caller already passes a refusal back.',
    output: [
      'Found 5 callers across 3 crates. Three already return the refusal straight to non:',
      '  crates/core/src/claims.rs:39   — creates the claim',
      '  crates/server/src/claims.rs:72 — sends the refusal back to the client',
      '  crates/cli/src/run.rs:51       — prints the message and exits 2',
      '',
      'Checking the two remaining callers in crates/server/tests/ now…',
    ].join('\n'),
  },
  'cmd-vite': {
    output: [
      '$ vite --port 5173',
      'ready in 312 ms',
      'Local:   http://localhost:5173/',
      '2:33:14 PM reloaded src/parts/refused.tsx',
      '2:45:02 PM loaded /issue/TST-14 200 (4 ms)',
      '2:46:19 PM loaded /issue/TST-12 200 (3 ms)',
    ].join('\n'),
    usedBy: {
      agent: 'agent-b',
      portrait: 'sheep-brown',
      issue: 'TST-12',
      note: 'For TST-12, drag a card between columns. Stopping it will interrupt agent-b’s browser check.',
    },
  },
  'old-helper-1': { finishedAt: nowSec - 660 },
  'old-helper-2': { finishedAt: nowSec - 550 },
  'old-cmd-1': { finishedAt: nowSec - 480 },
}

export const sampleRunningSource: RunningSource = {
  supported: true,
  data: sampleRunning,
  details: sampleDetails,
  onStop: (item) => { toast({ text: `Stopped “${item.what}”` }) },
  onAskAgentToStop: (item) => { toast({ text: `Asked agent-a to stop “${item.what}”` }) },
}

export const sampleFileText = [
  '14:22:01 Starting import check for TST-14',
  '14:22:02 Page 1: 50 items read, cursor = c_00050',
  '14:22:03 Page 2: 50 items read, cursor = c_00100',
  '14:22:04 Two concurrent claim requests arrived for TST-14',
  '14:22:04 Winner: agent-a · Refused: agent-b (exit code 2)',
  '14:22:05 All 100 items verified.',
].join('\n')

export const sampleFileContent: FileContent = {
  state: 'text',
  text: sampleFileText,
  lines: 6,
  whole: true,
}

export const sampleAvailableFiles: readonly AvailableFile[] = [
  { issue: 'TST-14', fileId: 5, name: 'import-log.txt', version: 1 },
]

/** Sample 1-to-1 talk with agent-a including a quoted-code owner message (CodeChat.png). */
export const sampleAgentTalk: readonly Line[] = [
  {
    said: {
      id: { message: 901 },
      by: 'owner',
      at: nowMs - 14 * minMs,
      text: 'Take TST-14 next, please. Two agents still got the same issue yesterday.',
      outside: false,
      answers: null,
      names: [],
      files: [],
      became: [],
      settled: null,
      opened_again: null,
    },
  },
  {
    said: {
      id: { message: 902 },
      by: 'agent-a',
      at: nowMs - 12 * minMs,
      text: 'I have TST-14. I moved the lock into one atomic database step in claims.rs and store.rs, and started a helper to check all callers while the tests run.',
      outside: false,
      answers: null,
      names: [],
      files: [{ id: 5, name: 'import-log.txt', version: 1, newest: 1, outside: false }],
      became: [],
      settled: null,
      opened_again: null,
    },
  },
  {
    said: {
      id: { message: 903 },
      by: 'owner',
      at: nowMs - 4 * minMs,
      text: `${formatCodeQuote({
        path: 'crates/core/src/claims.rs',
        from: 41,
        to: 46,
        code: [
          '    match store.take(issue, agent)? {',
          '        Taken::Yes(claim) => Ok(claim),',
          '        Taken::No(owner) => Err(Refused::HasIt {',
          '            who: owner.name,',
          '            since: owner.since,',
          '            free: store.next_free(agent)?,',
        ].join('\n'),
      })}\n\nShould \`next_free\` skip issues that are already blocked?`,
      outside: false,
      answers: null,
      names: [],
      files: [],
      became: [],
      settled: null,
      opened_again: null,
    },
  },
]

export type SidebarShowState = 'overview' | 'changes' | 'file' | 'tasks' | 'many' | 'empty'

export function isSidebarShow(value: string | null): value is SidebarShowState {
  return value === 'overview' || value === 'changes' || value === 'file' || value === 'tasks' || value === 'many' || value === 'empty'
}

export function initialGallerySidebarState(
  show: SidebarShowState | null,
  defaultOpen: boolean,
  defaultWidth = SIDEBAR_DEFAULT_WIDTH,
  selectedTask?: string,
): SidebarState {
  if (show === null) {
    return {
      v: 1,
      open: defaultOpen,
      width: defaultWidth,
      tabs: [{ id: 'overview', kind: 'overview' }],
      active: 'overview',
    }
  }
  switch (show) {
    case 'overview':
      return {
        v: 1,
        open: true,
        width: 384,
        tabs: [
          { id: 'overview', kind: 'overview' },
          { id: 'changes', kind: 'changes', issue: 'TST-14' },
          { id: 'tasks', kind: 'tasks' },
        ],
        active: 'overview',
      }
    case 'changes':
      return {
        v: 1,
        open: true,
        width: 480,
        tabs: [
          { id: 'overview', kind: 'overview' },
          { id: 'changes', kind: 'changes', issue: 'TST-14' },
        ],
        active: 'changes',
      }
    case 'file':
      return {
        v: 1,
        open: true,
        width: 420,
        tabs: [
          { id: 'overview', kind: 'overview' },
          { id: 'file', kind: 'file', issue: 'TST-14', fileId: 5, name: 'import-log.txt', version: 1 },
        ],
        active: 'file',
      }
    case 'tasks':
      return {
        v: 1,
        open: true,
        width: 420,
        tabs: [
          { id: 'overview', kind: 'overview' },
          { id: 'tasks', kind: 'tasks', selected: selectedTask },
        ],
        active: 'tasks',
      }
    case 'many': {
      const tabs: SideTab[] = [
        { id: 'overview', kind: 'overview' },
        { id: 'changes', kind: 'changes', issue: 'TST-14' },
        { id: 'diff-1', kind: 'diff', issue: 'TST-14', folder: '1', path: 'crates/core/src/claims.rs', lines: { from: 41, to: 46 } },
        { id: 'diff-2', kind: 'diff', issue: 'TST-14', folder: '1', path: 'crates/core/src/store.rs' },
        { id: 'diff-3', kind: 'diff', issue: 'TST-14', folder: '1', path: 'crates/core/tests/two_at_once.rs' },
        { id: 'file-5', kind: 'file', issue: 'TST-14', fileId: 5, name: 'import-log.txt', version: 1 },
        { id: 'tasks', kind: 'tasks' },
      ]
      return { v: 1, open: true, width: 460, tabs, active: 'diff-1' }
    }
    case 'empty':
      return {
        v: 1,
        open: true,
        width: 380,
        tabs: [
          { id: 'overview', kind: 'overview' },
          { id: 'changes', kind: 'changes' },
        ],
        active: 'changes',
      }
  }
}

/** Builds a `TalkSidebar` backed by gallery sample data for rooms or chats. */
export function buildGallerySidebar({
  controller,
  isEmpty,
  agentName,
  company,
  defaultWidth = SIDEBAR_DEFAULT_WIDTH,
  highlightInChanges,
}: {
  controller: SidebarController
  isEmpty: boolean
  agentName: string
  company?: string | undefined
  defaultWidth?: number | undefined
  highlightInChanges?: { from: number; to: number } | undefined
}): TalkSidebar {
  const running = isEmpty ? { supported: true, data: { since: nowSec, lines: [], tells: 'helpers_and_commands' as const } } : sampleRunningSource
  return {
    controller,
    defaultWidth,
    supportsTasks: true,
    runningCount: activeRunningCount(running.data),
    availableFiles: isEmpty ? [] : sampleAvailableFiles,
    quoteIssue: isEmpty ? undefined : 'TST-14',
    company,
    renderTab: (tab, { onQuote, onOpenOwnTab, defaultOverview }) => {
      switch (tab.kind) {
        case 'overview':
          return defaultOverview
        case 'changes':
          if (isEmpty) {
            return (
              <div className="sfile-pane">
                <Empty icon="code" title="No changes yet">
                  Start an agent on an issue in a Git folder, and its changes will appear here.
                </Empty>
              </div>
            )
          }
          return (
            <GalleryChangesTab
              data={sampleCodeData}
              highlightLines={highlightInChanges}
              onOpenOwnTab={onOpenOwnTab}
              onQuote={onQuote}
            />
          )
        case 'diff':
          return (
            <GalleryDiffTab
              data={sampleCodeData}
              path={tab.path}
              highlightLines={tab.lines}
              onQuote={onQuote}
            />
          )
        case 'file':
          return (
            <FileTabView
              issueId={tab.issue}
              fileName={tab.name}
              version={tab.version ?? 1}
              bytes={sampleFileText.length}
              content={sampleFileContent}
              fullPageHref={`#file-${String(tab.fileId)}`}
            />
          )
        case 'tasks':
          return (
            <TasksView
              source={running}
              agentName={agentName}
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

export function GalleryTasksInOverview({ onOpenTask }: { onOpenTask: (id: string) => void }) {
  return (
    <TasksSummary
      data={sampleRunning}
      details={sampleDetails}
      onSelect={onOpenTask}
    />
  )
}
