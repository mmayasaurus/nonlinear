import { expect, test } from 'vitest'
import type { Unsaved } from '../../store/store.ts'
import { savingOf, type Sent } from './sent.ts'

const sent = (stage: Sent['stage']): Sent => ({ issue: 'TST-1', place: 'title', words: 'Blue', stage })
const there = (state: Unsaved['state'], first = 7) => [{ first, key: 9, state, says: 'The words of the store.' } as Unsaved]
const inStore = sent({ is: 'sent', key: 7 })

test('a place says what the store says of its change, also once that was saved again under another number', () => {
  expect(savingOf(inStore, there('saving'))).toEqual({ state: 'saving', sent: 'Blue' })
  expect(savingOf(inStore, there('only_here'))).toEqual({ state: 'only_here', says: 'The words of the store.', sent: 'Blue' })
  expect(savingOf(inStore, there('refused'))).toEqual({ state: 'refused', says: 'The words of the store.', sent: 'Blue' })
})

test('it says nothing of what the window asks about, of somebody else’s change, and of what was let go', () => {
  expect(savingOf(inStore, there('changed'))).toBeUndefined()
  expect(savingOf(inStore, there('refused', 8))).toBeUndefined()
  expect(savingOf(inStore, [])).toBeUndefined()
})

test('what waits for its turn is on its way, and what can’t be done any more says why', () => {
  expect(savingOf(sent({ is: 'before' }), [])).toEqual({ state: 'saving', sent: 'Blue' })
  expect(savingOf(sent({ is: 'saved' }), [])).toEqual({ state: 'saved' })
  expect(savingOf(sent({ is: 'refused', says: 'It is gone.' }), [])).toEqual({ state: 'refused', says: 'It is gone.', sent: 'Blue' })
})
