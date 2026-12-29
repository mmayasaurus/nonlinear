import type { BelowAll, Did, DidLine, FoundInNotes, GoalView, LiveIssue, NotesView, OfferView } from '../screens/plan/made-of.ts'
import type { AskView } from '../wire/AskView.ts'
import type { ChatPage } from '../wire/ChatPage.ts'
import type { ChatSaid } from '../wire/ChatSaid.ts'
import { models } from './chats-samples.ts'
import { madeUp } from './made-up.ts'

// What a project's orchestrator says and does in the gallery, as in the drawings `LeadBoard`,
// `LeadIssue`, `LeadOffers`, `LeadNotes`, `LeadGoal`, `GoalPlan` and `GoalRun`.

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
  return { event, step: event, at: now - 3 * MINUTE, by: LEAD, issue: 'TST-23', what, before, after, can_undo: true, undone: false, outside: false, ...some }
}
const changed = (issue: string | null, ...lines: DidLine[]): Did => ({ issue, at: now - 3 * MINUTE, lines })

export const CHANGES = 'It can change issues, but it starts nobody.'

const place = models[0]?.place ?? { mac: { model: 1 } }
const sample = (id: number, foot: string, all: readonly { one: ChatSaid; below?: BelowAll[number] }[]): LeadSample => ({
  page: {
    chat: { id, name: 'What waits for what', place, model: 'Opus 5.6', used_at: now, state: 'quiet', found: null },
    tuning: { effort: 'high' }, instructions: '', said: all.map(({ one }) => one), more: false, limit: null,
  },
  below: Object.fromEntries(all.flatMap(({ one, below }) => (below ? [[one.id, below]] : []))),
  foot,
})

const trash: OfferView = {
  id: 7, what: { trash: { issue: 'TST-19' } }, title: 'Look for duplicates before filing a new issue',
  words: { button: 'Put TST-19 in the trash', says: 'It goes to the trash. Nobody has it, and you can take it out again.' },
  why: 'The window for a new issue shows them already, so nothing is left to do.', state: 'open',
}
const question: AskView = {
  id: 31, issue: null, crew: LEAD, question: 'What matters more to you until the holidays?', choices: ['The phone app', 'How it looks', 'Both the same'],
  pick: null, reason: null, meanwhile: null, asked_at: now - 3 * MINUTE, answer: null, answered_at: null, reported_by: null, reopened_at: null,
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
} satisfies Record<string, LeadSample>
