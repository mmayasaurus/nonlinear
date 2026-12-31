import { dayAt, later } from '../parts/days.ts'
import type { AboutPage, PageCompare, PageLine, PageView, ProjectFile, StretchPlace } from '../screens/docs/made-of.ts'
import type { CrewView } from '../wire/CrewView.ts'
import type { ProjectView } from '../wire/ProjectView.ts'

// Made-up pages for `gallery.html?only=docs`.

const MIN = 60_000
const DAY = 24 * 60 * MIN
export const now = Date.now()
export const today = dayAt(now)

export const crew: CrewView[] = (
  [
    ['agent-a', 'sheep-white'], ['agent-b', 'sheep-four-horns'], ['agent-c', 'skein-yellow'], ['agent-d', 'sheep-brown'], ['agent-e', 'spindle-blue'],
  ] as const
).map(([name, portrait], id) => ({ id, name, portrait, family: 'claude', strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: true }))

const project = (id: number, name: string, goal: string, color: string): ProjectView => ({
  id, team: 'TST', name, goal, color, state: 'started', priority: 0, labels: [], lead: 'agent-a', starts_on: null, due_on: null,
  health: null, orchestrator: null, shown_name: null, agreement: '',
})
export const projects = [
  project(1, 'Claims and status', 'How agents share work', 'prog'), project(2, 'Phone app', 'What works on the go', 'rev'),
  project(3, 'Look and feel', 'Colors, icons and wording', 'check'), project(4, 'GitHub', 'Pull requests and releases', 'done'),
]

const line = (id: number, name: string, more: Partial<PageLine> = {}): PageLine => ({
  id, name, parent: null, project: 1, owner: 'owner', checked: 'no', writer: 'owner', at: now - 40 * MIN, private: false, only_owner_writes: false, ...more,
})
export const lines: PageLine[] = [
  line(1, 'How claims work', { checked: { until: later(today, { days: 25 }) } }),
  line(2, 'When a claim ends', { parent: 1, owner: 'agent-a', writer: 'agent-a' }),
  line(3, 'What counts as quiet', { parent: 1 }),
  line(4, 'Writing a good brief', { owner: 'agent-b', checked: { due: later(today, { days: -26 }) }, at: now - 4 * DAY, writer: 'agent-b' }),
  line(5, 'How another tracker sends issues', { owner: 'agent-c', writer: 'agent-c' }),
  line(6, 'Trackers we looked at', { owner: 'agent-c', writer: 'agent-c', at: now - DAY }),
  line(7, 'Working without internet', { project: 2, owner: 'agent-d', writer: 'agent-d' }),
  line(8, 'Colors and icons', { project: 3, owner: 'agent-e', checked: { until: later(today, { days: 62 }) }, at: now - DAY, writer: 'agent-e' }),
  line(9, 'Which blue is ours', { project: 3, parent: 8, owner: 'agent-e', writer: 'agent-e' }),
  line(10, 'When we merge', { project: 4, owner: null, writer: 'agent-a', at: now - 9 * DAY }),
  line(11, 'How to help out', { project: 4, writer: 'agent-a', at: now - 9 * DAY, checked: { changed_since: { by: 'agent-a' } } }),
]

const file = (id: number, name: string, issue: string, project: number, author: string, at: number, versions = 1): ProjectFile => ({ id, name, issue, project, author, author_is_person: false, at, versions })
export const files: ProjectFile[] = [
  file(1, 'import-plan.md', 'TST-9', 1, 'agent-b', now - 2 * 60 * MIN),
  file(2, 'label-matches.csv', 'TST-9', 1, 'agent-c', now - 5 * 60 * MIN, 3),
  file(3, 'lock-screen.png', 'TST-18', 2, 'owner', now - DAY),
]

const FIRST = 'A claim means one agent is on an issue and nobody else should touch it. The first agent to ask gets it. Anyone after that '
const ENDS = [
  '| When | Then |', '|---|---|', '| The work is finished | The issue goes to review |', '| The agent hands it over | The next one reads its handoff first |',
]
const LAST = '| 30 quiet minutes pass | The claim ends, and the notes stay |'
const FILES = '| Its files still change | It doesn’t end yet |'
const SLEEPS = '- [ ] What happens while the Mac sleeps'
const BOXES = ['- [x] 30 minutes, and not an hour', '- [x] The notes stay when a claim ends']
const text = (first: string, rows: readonly string[], boxes: readonly string[], end = '') =>
  [
    `${FIRST}${first}`, '', '> A claim ends after 30 quiet minutes. The notes stay, so the next agent starts where the last one stopped.', '',
    '# When it ends', '', ...rows, '', '# Still to decide', '', ...BOXES, ...boxes, end,
  ].join('\n')

export const claims = text('is told who has it.', [...ENDS, LAST], [SLEEPS], '\nWhat is still missing: TST-17\n')
/** The same before an agent changed three places in it. */
export const before = text('has to wait.', [...ENDS, LAST], [])
export const after = text('is told who has it.', [...ENDS, FILES, LAST], [SLEEPS])

const BRIEF = [
  'A brief is what an agent reads before it begins. It says what is wanted, and how somebody can tell that it is done.', '',
  '# What belongs in it', '', '- One sentence on what is wanted', '- “Done means”, with lines that can be shown to work', '- What was tried before, and why it didn’t work', '- The pages that help, at most 5', '',
  '# What doesn’t', '', 'How to do it. The agent finds its own way, and asks if it can’t.', '',
].join('\n')
const DOUBTS = [
  'Things that I want to think about before I ask anybody.', '',
  '# About the agents', '', '- Is 30 minutes too short? I often leave for longer than that.', '- Do I need two accounts, or is one enough?', '- Which of them should check the work of the others?', '',
  '# About Nonlinear', '', '- Would anybody else want to use it?', '- Who could try it first?', '',
].join('\n')
const texts: Record<number, string> = { 1: claims, 4: BRIEF, 12: DOUBTS }

/** A page that only the owner sees. */
export const doubts = line(12, 'What I’m not sure about', { private: true })

export const viewOf = (one: PageLine): PageView => ({
  ...one, changed: null, here: [], beside: [], left_out: null, needs_work: null,
  checked_at: one.checked === 'no' ? null : now - 3 * 60 * MIN,
  text: texts[one.id] ?? `This is the page “${one.name}”.\n\n# What is in it\n\n- One thing\n- Another thing\n`,
})
/** What the agent changed: a paragraph, a row and a point. */
export const changedView = (one: PageLine): PageView => ({
  ...viewOf(one), text: after, checked: { changed_since: { by: 'agent-d' } }, writer: 'agent-d', at: now - MIN,
  changed: {
    by: 'agent-d', at: now - MIN, version: 9,
    places: [
      { line: 0, was: `${FIRST}has to wait.`, now: `${FIRST}is told who has it.` },
      { line: after.split('\n').indexOf(FILES), was: null, now: FILES },
      { line: after.split('\n').indexOf(SLEEPS), was: null, now: SLEEPS },
    ],
  },
})

const FIRST_BOTH = 'A claim ends after 30 quiet minutes.'
/** The owner and an agent have changed the same paragraph. */
export const bothView = (one: PageLine): PageView => {
  const text = [
    `${FIRST}is told who has it.`, '', 'A claim ends after 45 quiet minutes.', '', '# When it ends', '', ...ENDS, '', '# Still to decide', '', '- [x] The notes stay when a claim ends', SLEEPS, '',
  ].join('\n')
  return {
    ...viewOf(one), text, here: [{ name: 'agent-d', doing: 'Writing for TST-14' }],
    beside: [{ id: 7, line: 2, was: FIRST_BOTH, now: 'A claim ends after 45 quiet minutes.', text: `${FIRST_BOTH} A file that changes counts, too.`, author: 'agent-d', at: now - 2 * MIN }],
  }
}

/** An agent has taken out two paragraphs of the owner's. */
export const outView = (one: PageLine): PageView => ({
  ...viewOf(one), text: quiet, checked: 'no', checked_at: null, writer: 'agent-e',
  left_out: {
    by: 'agent-e', at: now - MIN, version: 5,
    pieces: LUNCH.map((text) => ({ line: 2, text, written_at: now - 60 * MIN })),
  },
})
const LUNCH = ['When I’m at lunch, nothing should end. Ask me first, and wait until I’m back.', 'The night counts, too. If an agent stops at 2 AM, its issue is free again at 2:30.']
const quietOf = (out: readonly string[]) =>
  [
    'An agent is quiet when nothing of it reaches Nonlinear: no note, no command, no changed file. After 30 minutes its claim ends.', '', ...out.flatMap((one) => [one, '']),
    '# What doesn’t count as quiet', '', '- It writes a note on the issue', '- It runs a command', '- A file in its worktree changes', '',
    '# What happens then', '', 'The claim ends and the notes stay. Then somebody else can take the issue.', '',
  ].join('\n')
const quiet = quietOf([])
/** The same with what was taken out. */
export const whole = quietOf(LUNCH)

/** The page before the agent's three places, beside the page as it is then. */
export const compared = (version: number): PageCompare => {
  const place = (was: string | null, wasLine: number, is: string | null, isLine: number): StretchPlace => ({ was, was_line: wasLine, now: is, now_line: isLine, by: 'agent-d' })
  const [first, last] = [`${FIRST}has to wait.`, `${FIRST}is told who has it.`]
  const same = (text: string) => ({ was: text, now: text, places: [] })
  return {
    version,
    sha: 'now',
    stretches: [
      { was: first, now: last, places: [place(first, 0, last, 0)] },
      same('> A claim ends after 30 quiet minutes. The notes stay, so the next agent starts where the last one stopped.\n\n# When it ends'),
      { was: [...ENDS, LAST].join('\n'), now: [...ENDS, FILES, LAST].join('\n'), places: [place(null, 4, FILES, 4)] },
      same('# Still to decide'),
      { was: BOXES.join('\n'), now: [...BOXES, SLEEPS].join('\n'), places: [place(null, 2, SLEEPS, 2)] },
    ],
  }
}

export const about: AboutPage = {
  links: [
    { kind: 'page', name: 'Writing a good brief', href: '#page-4' },
    { kind: 'issue', name: 'TST-14, Two agents can’t claim the same issue', href: '#TST-14', status: 'progress' },
    { kind: 'room', name: 'Everyone, on Monday', href: '#room-2' },
  ],
  versions: [
    { version: 9, author: 'agent-d', how: 'written', at: now - MIN, places: 3, left_out: 0, checked_by: null },
    { version: 8, author: 'owner', how: 'written', at: now - 3 * 60 * MIN, places: 1, left_out: 0, checked_by: 'owner' },
    { version: 7, author: 'agent-e', how: 'not_taken', at: now - 5 * 60 * MIN, places: 2, left_out: 2, checked_by: null },
    { version: 6, author: 'agent-a', how: 'written', at: now - DAY, places: 1, left_out: 0, checked_by: null },
    { version: 1, author: 'owner', how: 'written', at: now - 10 * DAY, places: 0, left_out: 0, checked_by: null },
  ],
}

/** So many pages, some of them inside others. */
export const many = (count: number): PageLine[] =>
  Array.from({ length: count }, (_, i) => line(i + 1, `Page number ${String(i + 1)}`, { parent: i % 10 === 0 ? null : i - (i % 10) + 1, owner: i % 3 === 0 ? 'owner' : 'agent-a' }))
