import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import { isOwnPicture } from './issues.tsx'
import { usualView } from './view.ts'

test('a change of Moved on counts as a change by others, even when the rows stay the same', () => {
  const base = {
    rows: madeUp,
    known,
    today: '2026-12-16',
    room: 'enough' as const,
    view: usualView,
    columns: {},
    movedOn: new Map([['TST-15', 2]]),
  }
  expect(isOwnPicture(base, base, {})).toBe(true)
  // A fresh map with the same entries doesn't break a local view change.
  expect(isOwnPicture(base, { ...base, movedOn: new Map([['TST-15', 2]]) }, {})).toBe(true)
  // Another count can make a card taller on the board, so it isn't one's own change.
  expect(isOwnPicture(base, { ...base, movedOn: new Map([['TST-15', 3]]) }, {})).toBe(false)
  expect(isOwnPicture(base, { ...base, movedOn: undefined }, {})).toBe(false)
  expect(isOwnPicture({ ...base, movedOn: undefined }, base, {})).toBe(false)
})
