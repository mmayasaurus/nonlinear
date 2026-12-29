import type { BelowAll, LiveIssue } from '../screens/plan/made-of.ts'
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
export const live: LiveIssue[] = madeUp.map((row) => (row.id === 'TST-21' ? { ...row, stuck_since: now - 25 * MINUTE } : row))

let ids = 0
const said = (by: ChatSaid['by'], words: string, minutes: number): ChatSaid => ({ id: ++ids, by, words, files: [], state: 'whole', model: null, at: now - minutes * MINUTE })
const you = (words: string, minutes = 4) => said('owner', words, minutes)
const it = (words: string, minutes = 4) => said('model', words, minutes)

export interface LeadSample {
  page: ChatPage
  below: BelowAll
  foot: string
}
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

export const leadSamples = {
  board: sample(21, CHANGES, [
    { one: you('What is TST-35 waiting for?') },
    { one: it('Three issues. The import holds it up the most, because agent-c is stuck.'), below: { issues: ['TST-21', 'TST-34', 'TST-14'] } },
    { one: you('The checks on the card matter more to me. Move that one up.') },
    { one: it('It’s the first one in To do now. I also made agent-b its owner, because agent-b knows pull requests.') },
  ]),
  issue: sample(22, CHANGES, [
    { one: you('What has to be done before the holidays?', 25) },
    { one: it('The import first. agent-c is nearly through with it.', 25), below: { issues: ['TST-21'] } },
    { one: you('TST-14 What is still missing here?', 2) },
    { one: it('One line of “Done means”: 200 claims at once. agent-a is building the test for it. Then another agent checks all of it.', 2), below: { issues: ['TST-14'] } },
  ]),
} satisfies Record<string, LeadSample>
