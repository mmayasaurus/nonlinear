import { expect, test } from 'vitest'
import { pathOf } from './path.ts'

/** Where the pieces of a line begin and end. */
const stops = (path: string) => [...path.matchAll(/[MCH][^MCH]*/g)].map(([piece]) => {
  const numbers = piece.slice(1).split(' ').map(Number)
  return piece.startsWith('H') ? `H${String(numbers[0])}` : numbers.slice(-2).join(' ')
})

test('from one column to the next it is one curve, and it ends before the head of the arrow', () => {
  expect(pathOf({ x: 190, y: 50 }, { x: 236, y: 150 }, 190)).toBe('M190 50C208 50 208 150 226 150')
})

test('a column on its way is passed from the left to the right, straight', () => {
  expect(stops(pathOf({ x: 190, y: 50 }, { x: 472, y: 50 }, 190, [{ x: 331, y: 180 }]))).toEqual(['190 50', '236 180', 'H426', '462 50'])
})

test('a line that leads back goes over both boxes, and comes in from the left like any other', () => {
  // From the third column to the first, past a point in the second.
  const path = pathOf({ x: 662, y: 150 }, { x: 0, y: 150 }, 190, [{ x: 331, y: 180 }])
  expect(stops(path)).toEqual(['662 150', '662 86', 'H472', '426 180', 'H236', '190 86', 'H0', '-10 150'])
  // Two issues that wait for each other: nothing lies between them.
  expect(stops(pathOf({ x: 426, y: 150 }, { x: 0, y: 150 }, 190))).toEqual(['426 150', '426 86', 'H236', '190 86', 'H0', '-10 150'])
})

test('to the pointer it leads wherever that is', () => {
  for (const to of [{ x: 200, y: 50 }, { x: 191, y: 900 }, { x: 100, y: 60 }, { x: -400, y: -50 }]) expect(pathOf({ x: 190, y: 50 }, to, 190)).not.toMatch(/NaN|undefined|Infinity/)
})
