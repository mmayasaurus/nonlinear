import { dayAt, later } from '../parts/days.ts'
import type { AboutPage, PageLine, PageView } from '../screens/docs/made-of.ts'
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
).map(([name, portrait], id) => ({ id, name, portrait, family: 'claude', strengths: '', account: null, teams: [], teams_in_trash: [] }))

const project = (id: number, name: string, goal: string, color: string): ProjectView => ({
  id, team: 'TST', name, goal, color, state: 'started', priority: 0, labels: [], lead: 'agent-a', starts_on: null, due_on: null,
  health: null, orchestrator: null, shown_name: null, agreement: '',
})
export const projects = [
  project(1, 'Claims and status', 'How agents share work', 'prog'), project(2, 'Phone app', 'What works on the go', 'rev'),
  project(3, 'Look and feel', 'Colors, icons and wording', 'check'), project(4, 'GitHub', 'Pull requests and releases', 'done'),
]

const line = (id: number, name: string, more: Partial<PageLine> = {}): PageLine => ({
  id, name, parent: null, project: 1, owner: 'owner', checked: 'no', writer: 'owner', at: now - 40 * MIN, ...more,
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

const FIRST = 'A claim means one agent is on an issue and nobody else should touch it. The first agent to ask gets it. Anyone after that '
const ENDS = [
  '| When | Then |', '|---|---|', '| The work is finished | The issue goes to review |', '| The agent hands it over | The next one reads its handoff first |',
]
const LAST = '| 30 quiet minutes pass | The claim ends, and the notes stay |'
const FILES = '| Its files still change | It doesn’t end yet |'
const SLEEPS = '- [ ] What happens while the Mac sleeps'
const text = (first: string, rows: readonly string[], boxes: readonly string[], end = '') =>
  [
    `${FIRST}${first}`, '', '> A claim ends after 30 quiet minutes. The notes stay, so the next agent starts where the last one stopped.', '',
    '# When it ends', '', ...rows, '', '# Still to decide', '', '- [x] 30 minutes, and not an hour', '- [x] The notes stay when a claim ends', ...boxes, end,
  ].join('\n')

export const claims = text('is told who has it.', [...ENDS, LAST], [SLEEPS], '\nWhat is still missing: TST-17\n')
/** The same before an agent changed three places in it. */
export const before = text('has to wait.', [...ENDS, LAST], [])
export const after = text('is told who has it.', [...ENDS, FILES, LAST], [SLEEPS])

export const viewOf = (one: PageLine): PageView => ({
  ...one, changed: null,
  text: one.id === 1 ? claims : `This is the page “${one.name}”.\n\n# What is in it\n\n- One thing\n- Another thing\n`,
})
/** What the agent changed: a paragraph, a row and a point. */
export const changedView = (one: PageLine): PageView => ({
  ...one, text: after, checked: { changed_since: { by: 'agent-d' } }, writer: 'agent-d', at: now - MIN,
  changed: {
    by: 'agent-d', at: now - MIN, version: 9,
    places: [
      { line: 0, was: `${FIRST}has to wait.`, now: `${FIRST}is told who has it.` },
      { line: after.split('\n').indexOf(FILES), was: null, now: FILES },
      { line: after.split('\n').indexOf(SLEEPS), was: null, now: SLEEPS },
    ],
  },
})

export const about: AboutPage = {
  here: [{ name: 'agent-a', doing: 'Reading for TST-14' }],
  links: [
    { kind: 'page', name: 'Writing a good brief', href: '#page-4' },
    { kind: 'issue', name: 'TST-14, Two agents can’t claim the same issue', href: '#TST-14', status: 'progress' },
  ],
  versions: [
    { version: 8, author: 'owner', how: 'written', at: now - 40 * MIN },
    { version: 7, author: 'agent-a', how: 'written', at: now - DAY },
    { version: 6, author: 'agent-c', how: 'not_taken', at: now - DAY - 60 * MIN },
  ],
}

/** So many pages, some of them inside others. */
export const many = (count: number): PageLine[] =>
  Array.from({ length: count }, (_, i) => line(i + 1, `Page number ${String(i + 1)}`, { parent: i % 10 === 0 ? null : i - (i % 10) + 1, owner: i % 3 === 0 ? 'owner' : 'agent-a' }))
