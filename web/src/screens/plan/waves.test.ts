import { expect, test } from 'vitest'
import type { PieceView } from './made-of.ts'
import { waves } from './waves.ts'

const piece = (key: string, who: number, ...after: string[]): PieceView => ({ key, title: key, done_means: [], after, who })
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
  expect(said([piece('a', 1), piece('b', 2), piece('c', 3)], 2)[0]?.[1]).toBe('2 agents at once')
  expect(said([piece('a', 1), piece('b', 2), piece('c', 3)], null)[0]?.[1]).toBe('3 agents at once')
  // One agent does one after the other.
  expect(said([piece('a', 1), piece('b', 1)])).toEqual([['First', 'one after the other', '1a 2b']])
})

test('the last one doesn’t say that somebody else does it if that isn’t so', () => {
  expect(said([piece('a', 1), piece('b', 1, 'a')])).toEqual([['First', '', '1a'], ['Last', 'when it is proven', '2b']])
  expect(said([piece('a', 1)])).toEqual([['First', '', '1a']])
})

test('a plan that goes in a circle, or waits for what isn’t there, still shows all of its pieces', () => {
  expect(said([piece('a', 1, 'b'), piece('b', 2, 'a'), piece('c', 3)]).flatMap(([, , its]) => its?.split(' '))).toEqual(['1c', '2a', '3b'])
  expect(said([piece('a', 1, 'gone')])).toEqual([['First', '', '1a']])
  expect(said([])).toEqual([])
})
