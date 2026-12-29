import { expect, test } from 'vitest'
import type { Step } from '../wire/Step.ts'
import type { Walk } from '../wire/Walk.ts'
import { atTheEnd, failOf, howIs, nameOf, pageAfter, pageBefore, pageNow, restOf, wordsOf, type SoFar } from './how.ts'

const step = (id: string, more: Partial<Step> = {}): Step => ({
  id, does: `Do ${id}. Then look.`, see: 'It is there.', go: null, go_says: null, different: null, picture: null, asks: [], check: { looks: id }, can_do: null,
  fails: [{ kind: 'full', words: 'Full.', probably: 'p', try_first: 't' }, { kind: 'other', words: 'No.', probably: 'p', try_first: 't' }],
  ...more,
})
const say = { check: { you_say: 'Nobody else knows.' } }
const walk = (...steps: Step[]): Walk => ({
  id: 'made-up', title: 'Set it up', chapter: 'phone', company: null, gets: 'It.', costs: 'Nothing.', have_ready: [], minutes: null, first: [],
  steps, beside: [], away: { ends: 'It ends.', stays: 'Nothing.', go: null, go_says: null, does: '' }, went_through: null,
})
const soFar = (more: Partial<SoFar> = {}): SoFar => ({ done: {}, said: {}, ...more })

test('green is only what was really looked at', () => {
  const looks = step('a')
  expect(howIs(looks, soFar())).toBe('todo')
  expect(howIs(looks, soFar({ said: { a: { works: { found: 'It' } } } }))).toBe('checked')
  expect(howIs(looks, soFar({ done: { a: 1 } }))).toBe('checked')
  // What only the person can know is never checked, whatever anybody says.
  const says = step('a', say)
  expect(howIs(says, soFar())).toBe('todo')
  expect(howIs(says, soFar({ done: { a: 1 } }))).toBe('said')
  expect(howIs(says, soFar({ said: { a: { works: { found: 'It' } } } }))).toBe('todo')
  expect(howIs(says, soFar({ done: { a: 1 }, said: { a: { works: { found: 'It' } } } }))).toBe('said')
})

test('a look that is newer counts more than what worked before', () => {
  const done = { a: 1 }
  expect(howIs(step('a'), soFar({ done, said: { a: { failed: { kind: 'full', theirs: null } } } }))).toBe('failed')
  expect(howIs(step('a'), soFar({ done, said: { a: { cant_tell: 'No internet.' } } }))).toBe('cant_tell')
  expect(howIs(step('a'), soFar({ done, said: { a: 'not_yet' } }))).toBe('todo')
})

test('a failure that nobody planned for is "other"', () => {
  expect(failOf(step('a'), 'full').words).toBe('Full.')
  expect(failOf(step('a'), 'something new').words).toBe('No.')
})

test('the first sentence is the name, and what is in backticks isn’t cut', () => {
  expect(nameOf('Paste the key. Nonlinear looks at it. Then it goes.')).toBe('Paste the key')
  expect(restOf('Paste the key. Nonlinear looks at it. Then it goes.')).toBe('Nonlinear looks at it. Then it goes.')
  expect(nameOf('Is it the same six digits? Say yes on the Mac.')).toBe('Is it the same six digits?')
  expect(nameOf('Put it up.')).toBe('Put it up')
  expect(restOf('Put it up.')).toBe('')
  expect(nameOf('Open `one. two` there. Then go.')).toBe('Open `one. two` there')
  // The same as in `crates/wire/tests/walks.rs`, which says whether a name is too long.
  expect(nameOf('Are they the same six digits? Press “Yes” on this Mac if they are.')).toBe('Are they the same six digits?')
  expect(nameOf('Stop! Look first.')).toBe('Stop!')
  expect(nameOf('Take version 2.1 of it')).toBe('Take version 2.1 of it')
})

test('words in backticks are signs, and one backtick alone is only a sign', () => {
  expect(wordsOf('One program called `non carry`, here')).toEqual([
    { is: 'words', text: 'One program called ' }, { is: 'signs', text: 'non carry' }, { is: 'words', text: ', here' },
  ])
  expect(wordsOf('One ` here')).toEqual([{ is: 'words', text: 'One ` here' }])
})

test('the steps come one after the other, and what only the person can say at the end stands on the last page', () => {
  const all = walk(step('a', say), step('b'), step('c'), step('d', say))
  expect(atTheEnd(all).map(({ id }) => id)).toEqual(['d'])
  expect(pageAfter(all, 'a')).toEqual({ on: 'step', step: 'b' })
  expect(pageAfter(all, 'c')).toEqual({ on: 'done' })
  expect(pageBefore(all, 'a')).toEqual({ on: 'before' })
  expect(pageBefore(all, 'c')).toEqual({ on: 'step', step: 'b' })
  // Where Nonlinear looks at nothing, every step has its own page.
  const said = walk(step('a', say), step('b', say))
  expect(atTheEnd(said)).toEqual([])
  expect(pageAfter(said, 'a')).toEqual({ on: 'step', step: 'b' })
  expect(pageAfter(said, 'b')).toEqual({ on: 'done' })
})

test('a page that was kept leads somewhere, also if its step is gone', () => {
  const all = walk(step('a', say), step('b'), step('c'), step('d', say))
  const gone = { on: 'step', step: 'gone' } as const
  const at = { step: 'gone', at: 5 }
  // What is there stays as it is.
  const page = { on: 'step', step: 'b' } as const
  expect(pageNow(all, page, undefined, soFar()).page).toBe(page)
  expect(pageNow(all, { on: 'half' }, { step: 'c', at: 5 }, soFar())).toEqual({ page: { on: 'half' }, stopped: { step: 'c', at: 5 } })
  // Nothing is done, one is, all are.
  expect(pageNow(all, gone, undefined, soFar()).page).toEqual({ on: 'before' })
  expect(pageNow(all, gone, undefined, soFar({ done: { a: 1 } })).page).toEqual({ on: 'step', step: 'b' })
  expect(pageNow(all, gone, undefined, soFar({ done: { a: 1, b: 2, c: 3 } })).page).toEqual({ on: 'done' })
  expect(pageNow(all, { on: 'half' }, at, soFar())).toEqual({ page: { on: 'before' }, stopped: at })
  expect(pageNow(all, { on: 'half' }, at, soFar({ done: { a: 1, b: 2 } }))).toEqual({ page: { on: 'half' }, stopped: { step: 'c', at: 5 } })
  // Nobody said where: the day of the last step that is done.
  expect(pageNow(all, { on: 'half' }, undefined, soFar({ done: { a: 1, b: 2 } })).stopped).toEqual({ step: 'c', at: 2 })
})

test('a look alone can tell where to go on without saying when', () => {
  const all = walk(step('a'), step('b'), step('c'))
  const works = { works: { found: 'It works.' } }
  const progress = soFar({ said: { a: works, b: works } })
  expect(pageNow(all, { on: 'half' }, undefined, progress)).toEqual({ page: { on: 'half' }, stopped: { step: 'c' } })
})
