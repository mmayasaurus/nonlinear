import { expect, test } from 'vitest'
import { stepFrom, type Placed } from './ways.ts'

const boxes: Placed[] = [
  { id: 'TST-1', x: 0, y: 100, piece: 0 }, { id: 'TST-14', x: 0, y: 400, piece: 1 },
  { id: 'TST-2', x: 200, y: 0, piece: 0 }, { id: 'TST-3', x: 200, y: 200, piece: 0 }, { id: 'TST-17', x: 200, y: 400, piece: 1 },
  { id: 'TST-4', x: 400, y: 100, piece: 0 },
]
const ties = [['1', '2'], ['1', '3'], ['2', '4'], ['3', '4'], ['14', '17']].map(([from = '', to = '']) => ({ from: `TST-${from}`, to: `TST-${to}` }))
const go = (id: string, key: string) => stepFrom(boxes, ties, id, key)

test('right goes along a line to what waits, left to what holds up, the nearest one first', () => {
  expect(go('TST-1', 'ArrowRight')).toBe('TST-2')
  expect(go('TST-3', 'ArrowRight')).toBe('TST-4')
  expect(go('TST-3', 'ArrowLeft')).toBe('TST-1')
  expect(go('TST-17', 'ArrowLeft')).toBe('TST-14')
  expect(go('TST-4', 'ArrowRight')).toBeNull()
  expect(go('TST-14', 'ArrowLeft')).toBeNull()
})

test('where the longest chain goes on, it goes there and not to the nearest one', () => {
  const chained = ties.map((tie) => ({ ...tie, isChain: tie.to === 'TST-3' || tie.from === 'TST-3' }))
  expect(stepFrom([...boxes, { id: 'TST-0', x: 0, y: 190, piece: 0 }], [...chained, { from: 'TST-0', to: 'TST-3', isChain: false }], 'TST-3', 'ArrowLeft')).toBe('TST-1')
  expect(stepFrom(boxes, chained, 'TST-1', 'ArrowRight')).toBe('TST-3')
})

test('down alone comes to every box, piece by piece, and up goes back', () => {
  const way = ['TST-1']
  for (let next = go('TST-1', 'ArrowDown'); next !== null; next = go(next, 'ArrowDown')) way.push(next)
  expect(way).toEqual(['TST-1', 'TST-2', 'TST-3', 'TST-4', 'TST-14', 'TST-17'])
  expect(way.slice(1).map((id) => go(id, 'ArrowUp'))).toEqual(way.slice(0, -1))
  expect([go('TST-3', 'Home'), go('TST-3', 'End')]).toEqual(['TST-1', 'TST-17'])
})

test('any other key, and a box that is gone, lead nowhere', () => {
  expect(go('TST-1', 'Enter')).toBeNull()
  expect(go('TST-99', 'ArrowDown')).toBeNull()
  expect(stepFrom([], [], 'TST-1', 'Home')).toBeNull()
})
