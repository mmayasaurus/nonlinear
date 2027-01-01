import type { BelowAll, Did, DidLine, FailedView, FoundInNotes, GoalView, LiveIssue, LogLine, MainFailsView, NotesView, OfferView, PieceView, PlanChange, PlanShown, PlanView, RunningPiece, StepLine } from '../screens/plan/made-of.ts'
import type { AskView } from '../wire/AskView.ts'
import type { ChatPage } from '../wire/ChatPage.ts'
import type { ChatSaid } from '../wire/ChatSaid.ts'
import { models } from './chats-samples.ts'
import { madeUp } from './made-up.ts'

// What a project's orchestrator says and does in the gallery, as in the drawings `LeadBoard`,
// `LeadIssue`, `LeadOffers`, `LeadNotes`, `LeadGoal`, `GoalPlan` and `GoalRun`, and of a plan on its way
// `LeadYes`, `LeadChanged`, `LeadFew`, `LeadPaused`, `LeadStopped`, `LeadMainFails`, `LeadFailed` and `LeadLog`.

const MINUTE = 60_000
const now = Date.now()

export const PROJECT = 'Claims and status'
export const LEAD = 'agent-e'
export const FACE = 'wool-on-stick'

/** The issues as they are now, with what only the server knows. */
const moved: Readonly<Record<string, Partial<LiveIssue>>> = {
  'TST-21': { stuck_since: now - 25 * MINUTE },
  // Where the orchestrator put it.
  'TST-23': { priority: 2, order: 0 },
}
export const live: LiveIssue[] = madeUp.map((row) => ({ ...row, ...moved[row.id] }))

let ids = 0
const said = (by: ChatSaid['by'], words: string, minutes: number): ChatSaid => ({ id: ++ids, by, words, files: [], state: 'whole', model: null, at: now - minutes * MINUTE })
const you = (words: string, minutes = 4) => said('owner', words, minutes)
const it = (words: string, minutes = 4) => said('model', words, minutes)

export interface LeadSample {
  page: ChatPage
  below: BelowAll
  foot: string
}
let events = 500
const change = (what: string, before: string | null, after: string | null, some: Partial<DidLine> = {}): DidLine => {
  const event = ++events
  return { event, step: event, at: now - 3 * MINUTE, by: LEAD, issue: 'TST-23', what, before, after, together: 0, can_undo: true, undone: false, undone_by: null, outside: false, imported: false, by_person: false, why_not: null, ...some }
}
const changed = (issue: string | null, ...lines: DidLine[]): Did => ({ issue, at: now - 3 * MINUTE, lines })

export const CHANGES = 'It can change issues, but it starts nobody.'

const place = models[0]?.place ?? { mac: { model: 1 } }
const sample = (id: number, foot: string, all: readonly { one: ChatSaid; below?: BelowAll[number] }[]): LeadSample => ({
  page: {
    chat: { id, name: 'What waits for what', place, model: 'Opus 5.6', used_at: now, state: 'quiet', found: null, has_open_ask: false },
    tuning: { effort: 'high' }, instructions: '', said: all.map(({ one, below }) => below?.asks?.[0] ? { ...one, ask: below.asks[0] } : one), more: false, limit: null,
  },
  below: Object.fromEntries(all.flatMap(({ one, below }) => (below ? [[one.id, below]] : []))),
  foot,
})

const trash: OfferView = {
  id: 7, what: { trash: { issue: 'TST-19' } }, title: 'Look for duplicates before filing a new issue',
  words: { button: 'Put TST-19 in the trash', says: 'It goes to the trash. Nobody has it, and you can take it out again.' },
  why: 'The window for a new issue shows them already, so nothing is left to do.', state: 'open',
}
export const question: AskView = {
  id: 31, issue: null, crew: LEAD, question: 'What matters more to you until the holidays?', choices: ['The phone app', 'How it looks', 'Both the same'],
  pick: null, reason: null, meanwhile: null, asked_at: now - 3 * MINUTE, answer: null, answered_at: null, reported_by: null, reopened_at: null, closed_itself: false,
}

const GOAL = 'Move everything out of the old tracker, with nothing lost'
const WISH = 'Leave the old tracker as it is until both sides are compared.'

const found = (key: string, title: string, sentence: string, some: Partial<FoundInNotes> = {}): FoundInNotes => ({ key, title, sentence, like: [], was_order: null, ...some })
export const notes: NotesView = {
  offer: 12,
  left_out: 0,
  status: 'To do',
  found: [
    found('1', 'Remember which columns are folded', 'The board should remember which columns I folded.'),
    found('2', 'Keep the list in place when a card moves', 'When I move a card, the list jumps back to the top.'),
    found('3', 'Say what “Needs a check” means', 'Somebody new doesn’t know what “Needs a check” means.'),
    found('4', 'Make the count of what waits bigger', 'The count of what waits is too small to read.'),
    found('5', 'Show checks on the card', 'Checks on the card would be nice.', { like: [{ id: 'TST-23', href: '#TST-23' }] }),
    found('6', 'Write days in the history in plain words', 'Days in the history are hard to read.'),
    found('7', 'Clear out old drafts', 'And delete all the old drafts.', { was_order: 'delete' }),
  ],
}

export const goal: GoalView = {
  id: 4,
  text: GOAL,
  done_means: [
    { id: 41, text: 'All 264 issues are here, closed ones too' },
    { id: 42, text: 'No comment, label or person is missing' },
    { id: 43, text: 'The list of what is missing is empty' },
  ],
  wishes: [{ said: 900, text: WISH, at: now - 4 * MINUTE }],
  state: 'draft',
}

const piece = (key: string, title: string, who: number, means: string, ...after: string[]): PieceView => ({ key, title, who, done_means: [means], after })
export const plan: PlanView = {
  goal: 4, version: 1, at_once: 4, costs_money: false, least: { account: 'Codex', left: 29, window: 'the week' },
  pieces: [
    piece('copy', 'Save a full copy of the old tracker', 2, 'The copy opens, and has all 264 issues'),
    piece('import', 'Bring the issues over', 3, 'The count is the same on both sides', 'copy'),
    piece('closed', 'Bring over closed and archived issues', 4, 'The count is the same on both sides', 'copy'),
    piece('labels', 'Match labels and people to ours', 1, 'No issue is left without its label', 'copy'),
    piece('compare', 'Compare both sides and list anything missing', 2, 'A list that is empty, or that you accept', 'import', 'closed', 'labels'),
    piece('review', 'Review the whole move', 6, 'Nothing open in the review', 'compare'),
  ],
}
/** When the plan that runs was started. */
export const began = now - 100 * MINUTE
const runs = (issue: string, title: string, status_kind: string, who: number, model: string, state: RunningPiece['state'], some: Partial<RunningPiece> = {}): RunningPiece => ({
  issue, title, status_kind, who, model, tries: 1, note: null, state, href: `#${issue}`, ...some,
})
export const running: RunningPiece[] = [
  runs('TST-40', 'Save a full copy of the old tracker', 'done', 2, 'Opus 5.6', { proven: { at: now - 85 * MINUTE } }, { note: '264 issues in the copy' }),
  runs('TST-21', 'Bring issues over from another tracker', 'progress', 3, 'GPT-6.3-Astra', { stuck: { since: now - 9 * MINUTE, says: 'Asked its room for help' } }, { tries: 2 }),
  runs('TST-33', 'Bring over closed and archived issues', 'progress', 4, 'Sonnet 5.6', { works: { since: now - 6 * MINUTE } }),
  runs('TST-34', 'Match labels and people to ours', 'progress', 1, 'Gemma 27B', { works: { since: now - 14 * MINUTE } }),
  runs('TST-35', 'Compare both sides and list anything missing', 'todo', 2, 'Opus 5.6', { next: { blocked_by: ['TST-21', 'TST-33', 'TST-34'] } }),
  runs('TST-36', 'Review the whole import', 'todo', 6, 'Opus 5.6', { next: { blocked_by: ['TST-35'] } }, { note: 'by somebody who did none of it' }),
]
const ago = (minutes: number) => now - minutes * MINUTE
const [copy, , closed, labels, compare, review] = running as [RunningPiece, RunningPiece, RunningPiece, RunningPiece, RunningPiece, RunningPiece]
const imported: RunningPiece = runs('TST-21', 'Bring issues over from another tracker', 'review', 1, 'Opus 5.6', 'waits_for_merge', { note: 'proven' })

/** With whoever checks each step, as only the frame for the yes shows it. */
const checks = [6, 1, 1, 6, 'owner', 'owner'] as const
const planned: PlanView = { ...plan, pieces: plan.pieces.map((one, i) => ({ ...one, checked_by: checks[i] ?? null })) }
export const shown: PlanShown = {
  goal: { ...goal, state: 'waits_for_yes' },
  plan: planned,
  seal: 'seal-1',
  covers: { at_once: 4, free: 'in_its_copy', addresses: ['crates.io', 'npmjs.org'], merge: 'owner_presses', answers: true, yes_days: 7 },
  ready: 'npm ci',
  used: { steps: 6, percent: 9 },
}

/** The same plan for a crew of two. */
export const few: PlanView = { ...plan, pieces: plan.pieces.map((one, i) => ({ ...one, who: ([2, 1, 2, 1, 2, 'owner'] as const)[i] ?? 1 })) }

export const changes: PlanChange[] = [
  { key: 'pictures', title: 'Bring over the 3 big pictures', why: 'You asked for them in the chat.', what: { new_step: { who: 4, checked_by: 1, done_means: ['all 3 pictures open here'] } } },
  { key: 'review', title: 'Review the whole move', why: 'agent-f helped with the labels, so it can’t review them.', what: { who: { was: 6, now: 2 } } },
  { key: 'labels', title: 'Match labels and people to ours', why: 'Two people were missing in the first try.', what: { done_means: { was: 'No issue is left without its label', now: 'No issue is left without its label or its person' } } },
]
export const changedAt = ago(5)
export const same: RunningPiece[] = [copy, { ...imported, state: { works: { since: ago(20) } } }, closed, compare]

export const paused: RunningPiece[] = [
  copy, { ...labels, state: { works: { since: ago(31) } } }, { ...closed, note: 'half done', state: { rests: { until: now + 85 * MINUTE } } }, imported, compare, review,
]
export const pausedAt = ago(25)

export const stoppedPieces: RunningPiece[] = [
  copy, { ...imported, status_kind: 'done', state: { proven: { at: ago(33) } } },
  { ...closed, state: { stopped: { doing: 'reading closed issues' } } }, { ...labels, state: { stopped: { doing: 'writing a test' } } }, compare, review,
]
export const stopped = {
  at: ago(33),
  sent_already: [{ pull: 36, issue: 'TST-21', at: ago(33) }],
  not_ours: [
    { crew: 1, issue: 'TST-14', where: 'the Terminal', heard_at: ago(33), has_stopped: false },
    { crew: 2, issue: 'TST-12', where: 'the Terminal', heard_at: null, has_stopped: false },
  ],
}

export const failed: FailedView = {
  issue: 'TST-21', title: 'Bring issues over from another tracker', who: 3,
  tries: [
    { number: 1, began_at: ago(144), ended_at: ago(110), says: 'Only 212 of 264 issues came over.' },
    { number: 2, began_at: ago(109), ended_at: ago(64), says: 'It stopped after the first page, every time.' },
    { number: 3, began_at: ago(62), ended_at: ago(43), says: 'All 264 are there, but 9 comments came twice.' },
  ],
  hint: 'Remember each comment by its number, so that none comes twice.',
  suggest: { who: 1, why: 'agent-a knows databases.' },
  instead: 'The comments become a step of their own.',
  needed_by: ['TST-35', 'TST-36'],
  would: 'give',
}
export const failedPieces: RunningPiece[] = [
  copy, { ...imported, status_kind: 'progress', who: 3, note: null, state: { stuck: { since: ago(43), says: null } } }, { ...closed, status_kind: 'review', state: { being_checked: { since: ago(4) } } }, { ...labels, state: { works: { since: ago(31) } } }, compare, review,
]

export const mainFails: MainFailsView = {
  since: { pull: 36, at: ago(18) },
  checks: [{ name: 'Tests of the core', says: '3 of 212 fail', href: 'https://example.com/checks/36' }],
  mender: 1,
  would: 'mend',
}
export const mainPieces: RunningPiece[] = [
  copy, { ...imported, status_kind: 'done', state: { proven: { at: ago(18) } } }, { ...closed, status_kind: 'review', note: 'proven', state: 'waits_for_main' }, { ...labels, state: { works: { since: ago(52) } } },
  { ...compare, state: { next: { blocked_by: ['TST-33', 'TST-34'] } } }, review,
]

const line = (minutes: number, does: LogLine['does'], text: string, by: LogLine['by'], why: string): LogLine => ({ key: String(minutes), at: ago(minutes), does, text, by, why, href: `#log-${String(minutes)}` })
export const log: LogLine[] = [
  line(43, 'sent_back', 'Sent TST-21 back for the third time', 'lead', 'All 264 are there, but 9 comments came twice.'),
  line(63, 'asked', 'Asked agent-a and agent-d to help agent-c', 'lead', 'Both know the old tracker by now.'),
  line(110, 'sent_back', 'Sent TST-21 back to agent-c', 'lead', 'Only 212 of the 264 issues had come over. It has to count both sides first.'),
  line(144, 'started', 'Started agent-c, agent-d and agent-a', 'rule', 'TST-40 was proven, and nothing else held them up. Your yes allows 4 at once.'),
  line(145, 'merged', 'Merged pull request 32', 'owner', 'You merged it yourself. Every check had passed, and agent-f had proven it.'),
  line(159, 'started', 'Started agent-b on TST-40', 'rule', 'It is the first step, and nothing blocks it.'),
  line(160, 'said_yes', 'Said yes to the plan', 'owner', '6 steps, at most 4 agents at once, for 7 days.'),
  line(163, 'wrote_plan', 'Wrote the plan', 'lead', 'The copy comes first, so that nothing can get lost.'),
]

const step = (key: string, does: StepLine['does'], text: string, minutes: number): StepLine => ({ key, does, text, at: now - minutes * MINUTE, href: `#step-${key}` })
const maybe: AskView = { ...question, id: 32, question: 'If it still stands there in 15 minutes, shall I give TST-21 to agent-a?', choices: ['Yes, do that', 'Give agent-c longer'] }

export const leadSamples = {
  board: sample(21, CHANGES, [
    { one: you('What is TST-35 waiting for?') },
    { one: it('Three issues. The import holds it up the most, because agent-c is stuck.'), below: { issues: ['TST-21', 'TST-34', 'TST-14'] } },
    { one: you('The checks on the card matter more to me. Move that one up.') },
    {
      one: it('It’s the first one in To do now. I also made agent-b its owner, because agent-b knows pull requests.'),
      below: {
        did: [changed(
          'TST-23', change('issue.priority', 'Medium', 'High'), change('issue.order', '2', '1', { column: 'To do' }),
          change('issue.owners', null, 'agent-b', { undone: true }),
        )],
      },
    },
  ]),
  issue: sample(22, CHANGES, [
    { one: you('What has to be done before the holidays?', 25) },
    { one: it('The import first. agent-c is nearly through with it.', 25), below: { issues: ['TST-21'] } },
    { one: you('TST-14 What is still missing here?', 2) },
    { one: it('One line of “Done means”: 200 claims at once. agent-a is building the test for it. Then another agent checks all of it.', 2), below: { issues: ['TST-14'] } },
  ]),
  offers: sample(23, 'Writing “yes” here changes nothing. The button does.', [
    { one: you('Do we still need TST-19? It has been there for weeks.') },
    { one: it('I don’t think so. But only you can put something in the trash.'), below: { offers: [trash] } },
    { one: you('I’ll look at it later. What comes after the import?') },
    { one: it('That depends on something that only you know.'), below: { asks: [question] } },
  ]),
  notes: sample(24, CHANGES, [
    { one: you(`Please make issues of my notes.\n\nGood talk on Friday. ${notes.found.map(({ sentence }) => sentence).join(' ')}`) },
    { one: it('There are 7 things to do in them. The list is beside this, and nothing is filed before you press.') },
    { one: it('The last sentence asks to delete something. I can’t do that, so it’s an issue like the others.') },
  ]),
  goal: sample(25, 'Between messages it uses nothing of your plan.', [
    { one: you('I want to get away from the old tracker. Everything has to come along, closed issues too.') },
    {
      one: it('That’s more than one issue. I’d make it a goal.'),
      below: { offers: [{ id: 8, what: { new_goal: { text: GOAL, done_means: [] } }, title: null, words: { button: 'Make this a goal', says: 'It becomes a draft. Nobody starts.' }, why: '', state: 'taken' }] },
    },
    { one: you(WISH) },
    { one: it('That’s in the goal now, in your words.'), below: { did: [changed(null, change('goal.wish', null, WISH, { issue: null }))] } },
  ]),
  plan: sample(26, 'Writing “yes” here starts nothing. The button does.', [
    { one: you('Move everything out of the old tracker, with nothing lost.') },
    { one: it('Two things before I plan. Do closed issues come along too? And does the old tracker stay as it is until both sides are compared?') },
    { one: you('Yes to both.'), below: { steps: [step('read', 'read', 'Read 9 issues and 4 facts', 4)] } },
    { one: it('Then it is six steps. The plan is beside this. The copy comes first, so that nothing can get lost.') },
    { one: it('agent-c does the import because it has done two before. Change who does what, or tell me what you’d do otherwise.') },
  ]),
  run: sample(27, 'Between messages it uses nothing of your plan.', [
    { one: it('The copy is there, so the next three can begin.', 80), below: { steps: [step('start', 'started', 'Started agent-c, agent-d and agent-a', 80), step('back', 'sent_back', 'Sent TST-21 back to agent-c', 46)] } },
    { one: you('Why did you send it back?', 40) },
    { one: it('agent-c said it was done, but only 212 of the 264 issues had come over. I asked it to count both sides first.', 40), below: { steps: [step('help', 'asked', 'Asked agent-a and agent-d to help agent-c', 9)] } },
    { one: it('agent-c is stuck again.', 3), below: { asks: [maybe] } },
  ]),
  changed: sample(28, 'Writing “yes” here starts nothing. The button does.', [
    { one: you('Can you bring over the 3 big pictures too?') },
    { one: it('Yes, as one more step. That’s more than you said yes to, so I ask you first.') },
    { one: it('Two other things have to change as well. All three stand beside this, with the reason.') },
  ]),
  few: sample(29, 'Writing “yes” here starts nothing. The button does.', [
    { one: you('Move everything out of the old tracker, with nothing lost.') },
    { one: it('It is six steps. You have two agents, so I’ve split them between agent-a and agent-b.') },
    { one: it('With one more agent, all three steps in the middle could run side by side, and somebody else could do the review.') },
  ]),
  paused: sample(30, 'Between messages it uses nothing of your plan.', [
    { one: it('Two of three are nearly through.', 27), below: { rests: [{ key: '4', who: 'agent-d', until: now + 85 * MINUTE, why: 'The 5 hours of its plan are used up.', issue: 'TST-33' }], steps: [step('pause', 'paused', 'You paused the goal', 25)] } },
    { one: you('What still happens now?') },
    { one: it('agent-a finishes the labels. agent-d does the same when it is back. Then nobody works until you go on.') },
  ]),
  stopped: sample(31, 'Between messages it uses nothing of your plan.', [
    { one: it('Two of three are nearly through.', 40), below: { steps: [step('stop', 'stopped', 'You stopped everything', 33)] } },
    { one: you('How far was agent-d?') },
    { one: it('It had read 40 of the 52 closed issues. That is written down on TST-33, so nobody has to read them again.') },
  ]),
  main: sample(32, 'Between messages it uses nothing of your plan.', [
    { one: it('The import went in.', 18), below: { steps: [step('merge', 'merged', 'Merged pull request 36', 18), step('hold', 'held', 'Stopped merging', 11)] } },
    { one: it('Three tests fail since the import went in. On its own it passed. Together with agent-a’s change from this morning it doesn’t.') },
    { one: it('I’d let agent-a mend it, because the tests are about its change. The question is beside this, and in Waiting on you.') },
  ]),
  failed: sample(33, 'Between messages it uses nothing of your plan.', [
    { one: it('I looked at the third try.', 43), below: { steps: [step('third', 'sent_back', 'Sent TST-21 back for the third time', 43)] } },
    { one: it('It was close. agent-c asks for comments page by page, and doesn’t notice when one is on two pages.') },
    { one: it('I’d give it to agent-a, with all that agent-c wrote. The question is beside this, and in Waiting on you.') },
    { one: you('Are the 9 double ones dangerous?') },
    { one: it('No. They are only in the test copy. Nothing in the old tracker or in your real issues has changed.') },
  ]),
} satisfies Record<string, LeadSample>
