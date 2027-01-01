import type { FaceName } from '../icons/portraits.tsx'
import type { CrewView } from '../wire/CrewView.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { AccountView } from '../wire/AccountView.ts'
import type { AgentWork } from '../wire/AgentWork.ts'
import type { CrewMember } from '../wire/CrewMember.ts'
import type { HookPlace } from '../wire/HookPlace.ts'
import type { PullMark } from '../wire/PullMark.ts'
import type { RetiredView } from '../wire/RetiredView.ts'
import type { PullSaid } from '../screens/crew/types.ts'
import type { Worktree } from '../wire/Worktree.ts'

// Made up, for the gallery and tests.

const copy = { repo: 'a/b', issue: null, pull: null, size: null, commit: 'a'.repeat(40) }
export const worktreeSamples: Omit<Worktree, 'seal'>[] = [
  { ...copy, branch: 'tst-1', folder: '/test/tst-1', verdict: 'can_go', size: 1_200_000 },
  { ...copy, branch: 'tst-2', folder: '/test/tst-2', verdict: { stays: [{ hidden: ['first.txt'] }, { uncommitted: ['second.txt'] }] } },
  { ...copy, branch: null, folder: '/test/tst-3', verdict: { stays: [{ cant_tell: 'This folder didn’t answer.' }] } },
]

const MINUTE = 60_000
const now = Date.now()
const before = (minutes: number) => now - minutes * MINUTE
/** A day as the core keeps it. */
const day = (ahead: number) => {
  const at = new Date(now + ahead * 1440 * MINUTE)
  return [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

const pull = (number: number, state: PullMark['state']): PullMark => ({ repo: 'somebody/something', number, state, from_outside: false })
const pulls: Record<string, PullMark[]> = {
  'TST-14': [pull(33, 'draft')], 'TST-29': [pull(26, 'merged')], 'TST-6': [pull(27, 'merged')], 'TST-8': [pull(25, 'merged')],
  'TST-28': [pull(32, 'open')], 'TST-9': [pull(24, 'open')],
}
function pullsOf(issue: string) {
  const its = pulls[issue] ?? []
  return { pulls: its, pulls_in_all: its.length }
}
const said: Record<number, PullSaid> = {
  33: { checks: { passed: 5, failed: 0, running: 1 }, comments: 1 },
  32: { checks: { passed: 5, failed: 1, running: 0 }, comments: 2 },
  24: { comments: 2 },
}
export const saidOf = ({ number }: PullMark) => said[number]

function row(number: number, title: string, status_kind: string, some: Partial<IssueRow> = {}): IssueRow {
  return {
    id: `TST-${String(number)}`, team: 'TST', title, status: 1, status_kind, priority: 0, type: null, area: null,
    project: null, parent: null, labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0],
    files: 0, comments: 0, starts_on: null, began_at: null, blocked_by: [], due_on: null, order: number, outside: false, created_at: before(9000), status_since: before(9000),
    updated_at: before(3), created_by: 'owner', finished_at: null, ...some, ...pullsOf(`TST-${String(number)}`),
  }
}
const claim = (crew: string, minutes: number, kind = 'work') => ({
  crew, kind, since: before(minutes), last_heard: before(1), running_quiet: false, ends_at: before(1 - 30),
})
const work = ({ has = [], checks = [], owns = [], lately = [], waiting_on_you = 0 }: Partial<AgentWork>): AgentWork => ({
  has, checks, owns, lately, waiting_on_you, pulls: has.flatMap(({ pulls }) => pulls), pulls_in_all: has.reduce((sum, one) => sum + one.pulls_in_all, 0),
  held_by: [...has, ...checks].map(({ id }) => [id, `session-${id}`]),
})
const agent = (id: number, letter: string, family: string, portrait: FaceName, strengths: string, account: string): CrewView => ({
  id, name: `agent-${letter}`, family, portrait, strengths, account, teams: [], teams_in_trash: [], on_shift: true,
})
const member = (crew: CrewView, heard: number, some: Partial<AgentWork>, on_shift = true): CrewMember => ({
  crew: { ...crew, on_shift }, working: on_shift && (some.has ?? []).length + (some.checks ?? []).length > 0, last_heard: before(heard), work: work(some),
})

const accountSeeds: readonly (Pick<AccountView, 'label' | 'program' | 'family' | 'signed_in' | 'own_folder'> & Partial<AccountView>)[] = [
  { label: 'Claude, account 1', program: 'claude', family: 'Claude', signed_in: 'plan', own_folder: false },
  { label: 'Claude, account 2', program: 'claude', family: 'Claude', signed_in: 'plan', own_folder: true },
  { label: 'Codex', program: 'codex', family: 'Codex', signed_in: 'plan', own_folder: false },
  { label: 'Gemini, in Antigravity', program: 'antigravity', family: 'Gemini', signed_in: 'no', own_folder: false },
  { label: 'GLM', program: 'claude', family: 'GLM', signed_in: 'no', own_folder: true, own_key: true, guide: 'https://example.com/guide' },
]

export const accounts: AccountView[] = accountSeeds.map((one, i): AccountView => ({
  id: one.own_folder ? i : null, installed: true, version: '2.1.354', own_key: false, guide: null,
  ...(i < 2 && { allowances: { at: before(1), allowances: [{
    name: 'Five hours', models: 'all', left: { percent: i === 0 ? 6 : 62 }, window: 300,
    starts_anew: before(-82), holds: 'together', costs_money: false, runs_out: null,
  }] } }),
  at_work: [], held: null, sign_out_warning: null, ...one,
}))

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

/** As the crew list brings them: only what each agent does now, and of an issue only the first of its
    pull requests. */
export const onlyFirst = (all: CrewMember[]) => manyIssues(all).map((one, i): CrewMember => (i > 0 ? one : {
  ...one, work: {
    ...one.work,
    has: one.work.has.map((has) => ({ ...has, pulls_in_all: has.pulls.length + 3 })),
    owns: [],
    lately: [],
  },
}))

/** The first agent may work in one more team, which is in the trash. All teams of the second one are. */
export const trashedTeams = (all: CrewMember[]) => all.map((one, i): CrewMember => (i > 1 ? one : {
  ...one, crew: { ...one.crew, teams: i === 0 ? ['TST'] : [], teams_in_trash: i === 0 ? ['OLD'] : ['OLD', 'BIN'] },
}))

/** Two that are retired, as they were in the crew. */
export const wereThere = [
  agent(9, 'i', 'Claude', 'sheep-tan-face', 'Everything small', 'Claude, account 2'),
  agent(10, 'j', 'Codex', 'sheep-gray', 'Tests', 'Codex'),
]
export const isRetired = ({ id, name, family, portrait }: CrewView, since: number, finished: number): RetiredView => ({ id, name, family, portrait, since, finished })
export const retired = wereThere.map((one, i) => isRetired(one, before(i === 0 ? 0.1 : 300), i === 0 ? 2 : 0))

export const hookPlaces: HookPlace[] = [
  { id: 'claude-1', name: 'Claude, account 1', program: 'claude', in: 'terminal', file: '~/.claude/settings.json', added: true, last_sign: before(0.3) },
  { id: 'claude-2', name: 'Claude, account 2', program: 'claude', in: 'terminal', file: '~/claude-2/settings.json', added: true, last_sign: before(1) },
  { id: 'codex-app', name: 'Codex, the app', program: 'codex', in: 'app', file: '~/codex-app/hooks.json', added: true, last_sign: null },
  { id: 'codex', name: 'Codex, in Terminal', program: 'codex', in: 'terminal', file: '~/.codex/hooks.json', added: false, last_sign: null },
  { id: 'glm', name: 'GLM', program: 'claude', in: 'terminal', file: '~/glm/settings.json', added: true, last_sign: before(0.1) },
].map((one) => ({ outdated: false, trouble: null, ...one }) as HookPlace)

/** Four lines like those that the server would show. */
export const linesOf = ({ program }: HookPlace) =>
  ['SessionStart', 'PostToolUse', 'Stop', 'SessionEnd'].map((moment, i) =>
    `"${moment}": [{"hooks": [{"type": "command", "command": "non hook --program ${program}"}]}]${i < 3 ? ',' : ''}`)
