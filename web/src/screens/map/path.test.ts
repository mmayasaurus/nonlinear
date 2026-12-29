import { expect, test } from 'vitest'
import { pathOf } from './path.ts'

/** Where the pieces of a line begin and end. */
const stops = (path: string) => [...path.matchAll(/[MCH][^MCH]*/g)].map(([piece]) => {
  const numbers = piece.slice(1).split(' ').map(Number)
  return piece.startsWith('H') ? `H${String(numbers[0])}` : numbers.slice(-2).join(' ')
})

test('from one column to the next it is one curve, and it ends before the head of the arrow', () => {
  expect(pathOf({ x: 190, y: 50 }, { x: 236, y: 150 })).toBe('M190 50C208 50 208 150 226 150')
})

test('a column on its way is passed from the left to the right, straight', () => {
  expect(stops(pathOf({ x: 190, y: 50 }, { x: 472, y: 50 }, [{ x: 331, y: 180 }]))).toEqual(['190 50', '236 180', 'H426', '462 50'])
})

test('a line that leads back leaves to the right, passes the columns the other way, and comes in from the left', () => {
  const path = pathOf({ x: 662, y: 50 }, { x: 0, y: 50 }, [{ x: 331, y: 180 }])
  expect(stops(path)).toEqual(['662 50', '426 180', 'H236', '-10 50'])
  expect(path).toBe('M662 50C722 50 486 180 426 180H236C176 180 -70 50 -10 50')
})
