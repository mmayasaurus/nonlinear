import type { FaceName } from '../icons/portraits.tsx'
import type { CrewView } from '../wire/CrewView.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { Account, AgentWork, CrewMember, HookPlace, PullMark, RetiredMember } from '../screens/crew/types.ts'

// Made up, for the gallery only.

const MINUTE = 60_000
const now = Date.now()
const before = (minutes: number) => now - minutes * MINUTE
/** A day as the core keeps it. */
const day = (ahead: number) => {
  const at = new Date(now + ahead * 1440 * MINUTE)
  return [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

function row(number: number, title: string, status_kind: string, some: Partial<IssueRow> = {}): IssueRow {
  return {
    id: `TST-${String(number)}`, team: 'TST', title, status: 1, status_kind, priority: 0, type: null, area: null,
    project: null, parent: null, labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0],
    files: 0, comments: 0, pulls: [], pulls_in_all: 0, due_on: null, order: number, outside: false, created_at: before(9000),
    updated_at: before(3), finished_at: null, ...some,
  }
}
const claim = (crew: string, minutes: number, kind = 'work') => ({
  crew, kind, since: before(minutes), last_heard: before(1), running_quiet: false,
})
const work = (some: Partial<AgentWork>): AgentWork => ({
  has: [], checks: [], owns: [], lately: [], waiting_on_you: 0, ...some,
})
const agent = (id: number, letter: string, family: string, portrait: FaceName, strengths: string, account: string): CrewView => ({
  id, name: `agent-${letter}`, family, portrait, strengths, account, teams: [], teams_in_trash: [],
})
const member = (crew: CrewView, heard: number, some: Partial<AgentWork>, on_shift = true): CrewMember => ({
  crew, on_shift, last_heard: before(heard), work: work(some),
})

export const accounts: Account[] = [
  { label: 'Claude, account 1', program: 'claude', family: 'Claude', signed_in: 'plan', own_folder: false },
  { label: 'Claude, account 2', program: 'claude', family: 'Claude', signed_in: 'plan', own_folder: true },
  { label: 'Codex', program: 'codex', family: 'Codex', signed_in: 'plan', own_folder: false },
  { label: 'Gemini, in Antigravity', program: 'antigravity', family: 'Gemini', signed_in: 'no', own_folder: false },
  { label: 'GLM', program: 'claude', family: 'GLM', signed_in: 'no', own_folder: true, own_key: true, guide: 'https://example.com/guide' },
].map((one) => ({ installed: true, own_key: false, guide: null, ...one }) as Account)

export const members: CrewMember[] = [
  member(agent(1, 'a', 'Claude', 'sheep-white', 'Tricky logic, databases', 'Claude, account 1'), 0.3, {
    has: [row(14, 'Two agents can’t claim the same issue', 'progress', { claim: claim('agent-a', 12), done_means: [2, 3] })],
    owns: [row(35, 'Compare both sides and list anything missing', 'todo', { flags: [{ blocked: { by: ['TST-21', 'TST-22', 'TST-23'] } }] })],
    lately: [
      { row: row(29, 'End a claim with a handoff', 'done', { finished_at: before(50) }), what: 'done', at: before(50) },
      { row: row(6, 'Undo anything an agent did', 'needs_check', { flags: ['needs_your_check'] }), what: 'done', at: before(1430) },
    ],
  }),
  member(agent(2, 'b', 'Codex', 'skein-yellow', 'Imports, data clean-up', 'Codex'), 2, {
    has: [row(21, 'Bring issues over from another tracker', 'progress', { claim: claim('agent-b', 65), done_means: [0, 3], due_on: day(-2), flags: ['stuck', 'waiting_on_you', 'flagged'] })],
    lately: [{ row: row(8, 'Show when an agent was last heard from', 'done', { finished_at: before(1400) }), what: 'done', at: before(1400) }],
    waiting_on_you: 1,
  }),
  member(agent(3, 'c', 'Codex', 'skein-red', 'Reviewing others’ work', 'Codex'), 1, {
    has: [row(28, 'Work without the internet, catch up later', 'review', { claim: claim('agent-c', 6), done_means: [1, 2], flags: [{ same_files: { with: ['TST-34'] } }] })],
    checks: [row(20, 'Say why a claim ended', 'needs_check', { claim: claim('agent-c', 18, 'check') })],
    lately: [{ row: row(24, 'Keep a draft when the window closes', 'done', { finished_at: before(90) }), what: 'checked', at: before(90) }],
  }),
  member(agent(4, 'd', 'Claude', 'sheep-four-horns', 'Planning, writing', 'Claude, account 1'), 8, {
    has: [row(15, 'Say what an answer changes', 'progress', { claim: claim('agent-d', 40), flags: ['waiting_on_you'] })],
    waiting_on_you: 2,
  }),
  member(agent(5, 'e', 'Gemini', 'spindle-blue', 'Research, long documents', 'Gemini, in Antigravity'), 0.2, {
    has: [row(34, 'Read what others wrote about hooks', 'progress', { claim: claim('agent-e', 180), flags: ['running_quiet'] })],
  }),
  member(agent(6, 'f', 'GLM', 'spool-green', 'Small, clear jobs', 'GLM'), 0.2, {
    checks: [row(3, 'One place for all the words', 'needs_check', { claim: claim('agent-f', 4, 'check') })],
  }),
  member(agent(7, 'g', 'Claude', 'sheep-brown', '', 'Claude, account 2'), 3, {}),
  member(agent(8, 'h', 'Claude', 'sheep-cream', 'Drawing, icons', 'Claude, account 2'), 160, {
    lately: [
      { row: row(9, 'Draw the pencil icon set', 'review', { flags: ['waiting_on_you', 'needs_owner'] }), what: 'let_go', at: before(130) },
      { row: row(22, 'Draw a mark for each priority', 'done', { finished_at: before(200) }), what: 'done', at: before(200) },
    ],
    waiting_on_you: 1,
  }, false),
]

/** The longest name there can be, and what comes with it. */
export const longMembers = members.map((one, i): CrewMember => (i > 1 ? one : {
  ...one,
  crew: { ...one.crew, name: (i === 0 ? 'agentwithoutaspace' : 'agent with many words ').repeat(6).slice(0, 100).trim(), strengths: 'Everythingthatnobodyelsewantstodo and also what somebody else would like to do, but has no time for' },
}))

/** Two agents that own very many issues each. */
export const manyIssues = (all: CrewMember[]) => all.map((one, i): CrewMember => (i > 1 ? one : {
  ...one, work: { ...one.work, owns: Array.from({ length: 80 }, (_, n) => row(100 + 100 * i + n, `Issue ${String(n + 1)} of many`, 'todo')) },
}))

/** The first agent may work in one more team, which is in the trash. All teams of the second one are. */
export const trashedTeams = (all: CrewMember[]) => all.map((one, i): CrewMember => (i > 1 ? one : {
  ...one, crew: { ...one.crew, teams: i === 0 ? ['TST'] : [], teams_in_trash: i === 0 ? ['OLD'] : ['OLD', 'BIN'] },
}))

export const retired: RetiredMember[] = [
  { crew: agent(9, 'i', 'Claude', 'sheep-tan-face', 'Everything small', 'Claude, account 2'), retired_at: before(0.1), finished: 2 },
  { crew: agent(10, 'j', 'Codex', 'sheep-gray', 'Tests', 'Codex'), retired_at: before(300), finished: 0 },
]

const pull = (number: number, state: PullMark['state'], some: Partial<PullMark> = {}): PullMark => ({
  number, state, url: `https://example.com/pull/${String(number)}`, ...some,
})
const pulls: Record<string, PullMark[]> = {
  'TST-14': [pull(33, 'draft', { checks: { passed: 5, failed: 0, running: 1 }, comments: 1 })],
  'TST-29': [pull(26, 'merged')],
  'TST-6': [pull(27, 'merged')],
  'TST-8': [pull(25, 'merged')],
  'TST-28': [pull(32, 'open', { checks: { passed: 5, failed: 1, running: 0 }, comments: 2 })],
  'TST-9': [pull(24, 'open', { comments: 2 })],
}
export const pullsOf = (issue: string) => pulls[issue] ?? []

export const hookPlaces: HookPlace[] = [
  { id: 'claude-1', name: 'Claude, account 1', program: 'claude', in: 'terminal', file: '~/.claude/settings.json', added: true, last_sign: before(0.3) },
  { id: 'claude-2', name: 'Claude, account 2', program: 'claude', in: 'terminal', file: '~/claude-2/settings.json', added: true, last_sign: before(1) },
  { id: 'codex-app', name: 'Codex, the app', program: 'codex', in: 'app', file: '~/codex-app/hooks.json', added: true, last_sign: null },
  { id: 'codex', name: 'Codex, in Terminal', program: 'codex', in: 'terminal', file: '~/.codex/hooks.json', added: false, last_sign: null },
  { id: 'glm', name: 'GLM', program: 'claude', in: 'terminal', file: '~/glm/settings.json', added: true, last_sign: before(0.1) },
].map((one) => ({ trouble: null, ...one }) as HookPlace)

/** Four lines like those that the server would show. */
export const linesOf = ({ program }: HookPlace) =>
  ['SessionStart', 'PostToolUse', 'Stop', 'SessionEnd'].map((moment, i) =>
    `"${moment}": [{"hooks": [{"type": "command", "command": "non hook --program ${program}"}]}]${i < 3 ? ',' : ''}`)
