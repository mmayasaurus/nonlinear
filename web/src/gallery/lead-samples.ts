import type { BelowAll, Did, DidLine, LiveIssue, OfferView } from '../screens/plan/made-of.ts'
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
} satisfies Record<string, LeadSample>
