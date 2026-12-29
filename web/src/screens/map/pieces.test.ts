import { expect, test } from 'vitest'
import { inOrder } from './links.ts'
import { line, row } from './made-rows.ts'
import { outline } from './outline.ts'
import { pieces } from './pieces.ts'

const ids = (...numbers: number[]) => numbers.map((one) => `TST-${String(one)}`)
const steps = { measure: 'steps', opened: [], isAll: false } as const

test('what hangs together is one piece, the biggest first, and what has no line is in none', () => {
  const rows = [row('TST-7'), ...line(1, 2), ...line(11, 14), row('TST-15', ['TST-13']), row('TST-20', ['TST-1'], { status_kind: 'done' })]
  expect(pieces(rows).map((piece) => piece.map(({ id }) => id))).toEqual([ids(11, 12, 13, 14, 15), ids(1, 2)])
  expect(pieces([])).toEqual([])
})

test('a map has what is tied, says what isn’t, and which line belongs to the longest chain', () => {
  const rows = [...line(1, 3), row('TST-8', ['TST-1']), row('TST-9'), row('TST-10', [], { status_kind: 'done' })]
  const map = outline(rows, rows, steps)
  expect(map.boxes).toEqual([
    { id: 'TST-1', step: 1, isHidden: false, more: 0 }, { id: 'TST-2', step: 2, isHidden: false, more: 0 },
    { id: 'TST-3', step: 3, isHidden: false, more: 0 }, { id: 'TST-8', step: null, isHidden: false, more: 0 },
  ])
  expect(map.ties).toEqual([
    { from: 'TST-1', to: 'TST-2', isChain: true }, { from: 'TST-1', to: 'TST-8', isChain: false }, { from: 'TST-2', to: 'TST-3', isChain: true },
  ])
  // TST-9 alone. What is finished waits for nothing any more, and nobody asks.
  expect(map.alone).toBe(1)
  // Once the first one is finished, these three can follow.
  expect(map.follow).toBe(3)
  expect(map.cut).toEqual([])
})

test('what the filter hides is there if it is tied to something of the view, or in the chain', () => {
  const rows = [...line(1, 5), row('TST-8', ['TST-7']), row('TST-7')]
  const map = outline(rows, rows.filter(({ id }) => id === 'TST-1' || id === 'TST-5'), steps)
  expect(map.boxes.filter(({ isHidden }) => isHidden).map(({ id }) => id)).toEqual(ids(2, 3, 4))
  expect(map.boxes.map(({ id }) => id)).not.toContain('TST-7')
})

test('a piece of more than 500 shows its longest chain and two steps around it, and says how many more hang on a box', () => {
  // The chain, one issue that waits for its first one, and 500 one after the other behind that.
  const chain = line(1, 600)
  const side = line(1_001, 1_500)
  side[0] = row('TST-1001', ['TST-300'])
  const rows = [...chain, ...side, ...line(2_001, 2_002)]
  const map = outline(rows, rows, steps)
  const drawn = map.boxes.map(({ id }) => id)
  expect(map.chain.ids).toHaveLength(800)
  expect(map.cut).toEqual([1_100])
  // From 300 the chain goes the longer way, and two steps of the other one are there.
  expect(drawn).toEqual([...ids(...Array.from({ length: 302 }, (_, i) => i + 1)), ...side.map(({ id }) => id), 'TST-2001', 'TST-2002'].sort(inOrder))
  expect(map.boxes.filter(({ more }) => more > 0)).toEqual([{ id: 'TST-302', step: null, isHidden: false, more: 298 }])

  const opened = outline(rows, rows, { ...steps, opened: ['TST-302'] })
  expect(opened.boxes).toHaveLength(1_102)
  expect(opened.boxes.every(({ more }) => more === 0)).toBe(true)
  expect(outline(rows, rows, { ...steps, isAll: true }).cut).toEqual([])
})

test('what a press on “more” draws is only what hangs on that box', () => {
  const rows = [...line(1, 600), ...line(1_001, 1_006), ...line(2_001, 2_009)]
  rows[600] = row('TST-1001', ['TST-10'])
  rows[606] = row('TST-2001', ['TST-20'])
  const map = outline(rows, rows, steps)
  expect(map.boxes.filter(({ more }) => more > 0).map(({ id, more }) => [id, more])).toEqual([['TST-1002', 4], ['TST-2002', 7]])
  const after = outline(rows, rows, { ...steps, opened: ['TST-1002'] })
  expect(after.boxes).toHaveLength(map.boxes.length + 4)
  expect(after.boxes.filter(({ more }) => more > 0).map(({ id }) => id)).toEqual(['TST-2002'])
})

test('a big piece that is nothing but a circle is drawn from its first issue on', () => {
  const rows = line(1, 700)
  rows[0] = row('TST-1', ['TST-700'])
  const map = outline(rows, rows, steps)
  expect(map.circles[0]).toHaveLength(700)
  expect(map.boxes.map(({ id }) => id)).toEqual(ids(1, 2, 3, 699, 700))
  expect(map.boxes.filter(({ more }) => more > 0).map(({ more }) => more)).toEqual([695, 695])
})
