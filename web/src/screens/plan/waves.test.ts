import { expect, test } from 'vitest'
import type { Doer, PieceView } from './made-of.ts'
import { sideBySide, waves, widest } from './waves.ts'

const piece = (key: string, who: Doer, ...after: string[]): PieceView => ({ key, title: key, done_means: [], after, who })
const said = (pieces: PieceView[], atOnce: number | null = 4) => waves(pieces, atOnce).map(({ title, sub, pieces: its }) => [title, sub, its.map(({ key, number }) => `${String(number)}${key}`).join(' ')])

test('a plan stands in the order in which it is done, and what goes side by side stands together', () => {
  expect(said([piece('copy', 1), piece('import', 2, 'copy'), piece('closed', 3, 'copy'), piece('labels', 4, 'copy'), piece('compare', 1, 'import', 'closed', 'labels'), piece('review', 5, 'compare')])).toEqual([
    ['First', '', '1copy'],
    ['Then, side by side', '3 agents at once', '2import 3closed 4labels'],
    ['Then', 'when all three are proven', '5compare'],
    ['Last', 'by somebody who did none of it', '6review'],
  ])
})

test('it says how many can really work at once', () => {
  expect(said([piece('a', 1), piece('b', 2), piece('c', 3)], 2)[0]?.[1]).toBe('2 at once, and the third after them')
  expect(said([piece('a', 1), piece('b', 2), piece('c', 1), piece('d', 2)])[0]?.[1]).toBe('2 at once, and the other 2 after them')
  expect(said([piece('a', 1), piece('b', 2), piece('c', 3)], null)[0]?.[1]).toBe('3 agents at once')
  // One agent does one after the other.
  expect(said([piece('a', 1), piece('b', 1)])).toEqual([['First', 'one after the other', '1a 2b']])
})

test('the last one doesn’t say that somebody else does it if that isn’t so', () => {
  expect(said([piece('a', 1), piece('b', 1, 'a')])).toEqual([['First', '', '1a'], ['Last', 'when it is proven', '2b']])
  expect(said([piece('a', 1)])).toEqual([['First', '', '1a']])
})

test('if every agent had a part in it, the last look is the owner’s', () => {
  expect(said([piece('a', 1), piece('b', 2, 'a'), piece('c', 'owner', 'b')]).at(-1)).toEqual(['Last', 'both agents had a part in it, so this one is yours', '3c'])
  expect(said([piece('a', 1), piece('b', 'owner', 'a')]).at(-1)?.[1]).toBe('your agent had a part in it, so this one is yours')
  // The owner did some of it too.
  expect(said([piece('a', 1), piece('b', 'owner', 'a'), piece('c', 'owner', 'b')]).at(-1)?.[1]).toBe('when it is proven')
})

test('which steps go side by side, in one sentence', () => {
  const all = waves([piece('a', 1), piece('b', 2, 'a'), piece('c', 3, 'a'), piece('d', 4, 'a'), piece('e', 1, 'b', 'c', 'd'), piece('f', 2, 'b', 'c', 'd')], 4)
  expect(sideBySide(all, null)).toBe('Steps 2 to 4, and 5 and 6 side by side')
  // With a limit smaller than a step, it says how many work at once, and never claims all of them do.
  expect(sideBySide(all, 2)).toBe('Steps 2 to 4, 2 at once; steps 5 and 6 side by side')
  const three = waves([piece('a', 1), piece('b', 2), piece('c', 3)], 2)
  expect(sideBySide(three, 2)).toBe('Steps 1 to 3, 2 at once')
  const four = waves([piece('a', 1), piece('b', 2), piece('c', 3), piece('d', 4)], 2)
  expect(sideBySide(four, 2)).toBe('Steps 1 to 4, 2 at once')
  // One agent with two pieces does them one after the other.
  expect(sideBySide(waves([piece('a', 1), piece('b', 2), piece('c', 1)], 4), 4)).toBe('Steps 1 to 3, 2 at once')
  expect(sideBySide(waves([piece('a', 1), piece('b', 2), piece('c', 1), piece('d', 2)], 4), 4)).toBe('Steps 1 to 4, 2 at once')
  // One at a time is never side by side, however many could be.
  expect(sideBySide(all, 1)).toBe('')
  expect(widest(all)).toBe(3)
  expect(sideBySide(waves([piece('a', 1), piece('b', 1)], 4), 4)).toBe('')
  expect(waves([piece('a', 1), piece('b', 1, 'a'), piece('c', 2, 'a'), piece('d', 3, 'b', 'c')], 1).map(({ title, sub }) => [title, sub])[1]).toEqual(['Then', 'one after the other'])
})

test('a plan that goes in a circle, or waits for what isn’t there, still shows all of its pieces', () => {
  expect(said([piece('a', 1, 'b'), piece('b', 2, 'a'), piece('c', 3)]).flatMap(([, , its]) => its?.split(' '))).toEqual(['1c', '2a', '3b'])
  expect(said([piece('a', 1, 'gone')])).toEqual([['First', '', '1a']])
  expect(said([])).toEqual([])
})
