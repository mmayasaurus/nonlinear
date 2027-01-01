import { expect, test, vi } from 'vitest'
import type { SuggestionsAnswered } from '../../wire/SuggestionsAnswered.ts'

const sent: unknown[] = []
let said: SuggestionsAnswered
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => ({ whichData: () => 1 }),
  useNotNow: () => undefined,
  useBasics: () => ({ crew: [], retired: [], owner_name: null }),
  useDrafts: () => undefined,
  useAnswer: () => ({ answer: { version: 3, waiting: [{ id: 4, revision: 7 }, { id: 5, revision: 9 }], past: [] } }),
}))
vi.mock('../panes/said-here.ts', () => ({
  useSaidHere: () => (op: unknown) => {
    sent.push(op)
    return Promise.resolve(said)
  },
}))
const { useSuggestions } = await import('./suggestions.tsx')

test('an answer and a reply say which words were read, and what wasn’t applied is a no', async () => {
  const of = useSuggestions(1, 0)
  said = { done: [], skipped: [{ id: 5, reason: 'edited', places: [] }], version: 3 }
  await expect(of.answer([5], 'accept')).rejects.toThrow(/edited meanwhile/)
  expect(sent.at(-1)).toMatchObject({ answer_suggestions: { ids: [5], version: 3, revisions: [9] } })
  said = { done: [4], skipped: [{ id: 5, reason: 'edited', places: [] }], version: 4 }
  await of.answer([4, 5], 'accept')
  expect(sent.at(-1)).toMatchObject({ answer_suggestions: { revisions: [7, 9] } })
  await of.reply(5, 'Yes.')
  expect(sent.at(-1)).toMatchObject({ answer_note: { note: 5, change_ref: '9' } })
})
