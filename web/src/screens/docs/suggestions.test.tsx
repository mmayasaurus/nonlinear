import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Draft } from '../../parts/drafts.ts'
import type { PageSource } from '../../wire/PageSource.ts'
import type { SuggestionsAnswered } from '../../wire/SuggestionsAnswered.ts'
import type { SuggestionView } from '../../wire/SuggestionView.ts'
import { Around } from '../shell/around.ts'

const sent: unknown[] = []
let said: SuggestionsAnswered
let waiting: Partial<SuggestionView>[] = []
let past: SuggestionView[] = []
let drafts: Record<string, Record<string, Draft>> = {}
let answers = { waiting, of: new Map<number, unknown>() }
const nothing = () => undefined
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => ({ whichData: () => 1, write: nothing }),
  useNotNow: () => undefined,
  useBasics: () => ({ crew: [], retired: [], owner_name: null }),
  useDrafts: (about: string) => ({ drafts: drafts[about] ?? {}, write: nothing, putAway: nothing, throwAway: nothing }),
  useAllDrafts: () => Object.entries(drafts).flatMap(([about, its]) => Object.entries(its).map(([name, draft]) => ({ about, name, ...draft }))),
  useAnswer: (op?: { suggestions: { past: number } } | { pages: unknown } | { window: { text_page_links: { source: PageSource } } }) => {
    if (op && 'pages' in op) return { answer: [{ id: 8, name: 'New title', project: null }] }
    if (op && 'window' in op) {
      const { source } = op.window.text_page_links
      return { answer: 'reply' in source && source.reply === 12 ? [['Old title', 8]] : [] }
    }
    // The same answer is the same object, as from the store.
    if (op && answers.waiting !== waiting) answers = { waiting, of: new Map() }
    if (op && !answers.of.has(op.suggestions.past)) answers.of.set(op.suggestions.past, { version: 3, text: 'It ends.', marks: [], waiting, past: past.slice(0, op.suggestions.past), past_total: past.length })
    return { answer: op && answers.of.get(op.suggestions.past) }
  },
}))
vi.mock('../panes/said-here.ts', () => ({
  useSaidHere: () => (op: unknown) => {
    sent.push(op)
    return Promise.resolve(said)
  },
}))
const { PageReview, SuggestedInInbox, useSuggestions } = await import('./suggestions.tsx')

beforeEach(() => {
  waiting = [{ id: 4, revision: 7 }, { id: 5, revision: 9 }]
  past = []
  drafts = {}
})

test('an answer and a reply say which words were read, and what wasn’t applied is a no', async () => {
  const of = useSuggestions(1, 0)
  said = { done: [], skipped: [{ id: 5, reason: 'edited', places: [] }], version: 3 }
  await expect(of.answer([5], 'accept')).rejects.toThrow(/edited meanwhile/)
  expect(sent.at(-1)).toMatchObject({ answer_suggestions: { ids: [5], version: 3, revisions: [9] } })
  said = { done: [4], skipped: [{ id: 5, reason: 'edited', places: [] }], version: 4 }
  await of.answer([4, 5], 'accept')
  expect(sent.at(-1)).toMatchObject({ answer_suggestions: { revisions: [7, 9] } })
  await of.reply({ id: 5, revision: 9 }, 'Yes.')
  expect(sent.at(-1)).toMatchObject({ answer_note: { note: 5, change_ref: '9' } })
})

test('what was being written stays in sight when somebody else answers the suggestion', () => {
  const one: SuggestionView = {
    id: 4, revision: 7, author: 'agent-a', at: 0, why: 'Clearer.', refused: false, helped: [], sections: [], changed: [], may_decide: true,
    replies: [{ id: 12, author: 'agent-b', body: 'See [[Old title]].', at: 0, change_ref: null }],
    places: [{ was: 'It ends.', now: 'It expires.' }], decided: { how: 'accepted', by: 'agent-b', at: 0, why: null, version: 3 },
  }
  const other: SuggestionView = { ...one, id: 5, why: 'The other one.', decided: null, replies: [] }
  past = [{ ...one, id: 6, why: 'Nobody wrote here.' }, one]
  drafts = { 'note-4': { 'edit-0': { from: 'It expires.', text: 'It stops.' }, answer: { from: '', text: 'Why that word?' } }, 'note-99': { answer: { from: '', text: 'To a note.' } } }
  const around = { entry: 'here', instead: false, takeKeys: () => nothing, isBuilt: () => true, team: undefined }
  const show = (screen: React.ReactNode) => renderToStaticMarkup(<Around value={around}>{screen}</Around>)
  const page = (isShown: boolean) => show(<PageReview page={1} waiting={waiting.length} isShown={isShown} onShow={nothing} returnTo={() => null} />)
  const inbox = (isGone: boolean) => show(<SuggestedInInbox page={1} by="agent-a" isGone={isGone} />)
  const hasWords = (shown: string) => {
    expect(shown).toContain('accepted this suggestion while you were writing.')
    expect(shown).toMatch(/It stops\..*Copy draft.*Discard my draft/s)
    expect(shown).toMatch(/<(textarea|input)[^>]*Why that word\?|>Why that word\?<\/textarea>/)
    expect(shown).toMatch(/>Reply</)
    expect(shown).toMatch(/href="\/docs\?doc=8"[^>]*>Old title<\/a>/)
    expect(shown).not.toMatch(/Nobody wrote here|To a note/)
  }
  // Another one waits still, and then that was the last one.
  waiting = [other]
  for (const shown of [page(true), page(false), inbox(false)]) hasWords(shown)
  expect(page(true)).toContain('The other one.')
  waiting = []
  for (const shown of [page(false), inbox(true)]) hasWords(shown)
  // Without such words nothing is there.
  drafts = {}
  expect([page(false), inbox(true)]).toEqual(['', ''])
})
