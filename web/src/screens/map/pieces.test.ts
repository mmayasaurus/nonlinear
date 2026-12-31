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
    { id: 'TST-1', step: 1, isHidden: false, more: 0, waits: [], holds: ids(2, 8) },
    { id: 'TST-2', step: 2, isHidden: false, more: 0, waits: ids(1), holds: ids(3) },
    { id: 'TST-3', step: 3, isHidden: false, more: 0, waits: ids(2), holds: [] },
    { id: 'TST-8', step: null, isHidden: false, more: 0, waits: ids(1), holds: [] },
  ])
  expect(map.ties).toEqual([
    { from: 'TST-1', to: 'TST-2', isChain: true }, { from: 'TST-1', to: 'TST-8', isChain: false }, { from: 'TST-2', to: 'TST-3', isChain: true },
  ])
  // TST-9 alone. What is finished waits for nothing any more, and nobody asks.
  expect(map.alone).toBe(1)
  // Once the first one is finished, these three can follow.
  expect(map.begins).toEqual({ id: 'TST-1', follow: 3 })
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
  expect(map.boxes.filter(({ more }) => more > 0)).toEqual([{ id: 'TST-302', step: null, isHidden: false, more: 298, waits: ids(301), holds: ids(303) }])

  const opened = outline(rows, rows, { ...steps, opened: ['TST-302'] })
  expect(opened.boxes).toHaveLength(1_102)
  expect(opened.expanded).toBe(298)
  expect(opened.boxes.every(({ more }) => more === 0)).toBe(true)
  expect(outline(rows, rows, { ...steps, isAll: true })).toMatchObject({ cut: [], big: [1_100] })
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
  // The two boxes at the cut still say who waits on the other side of it.
  expect(map.boxes.find(({ id }) => id === 'TST-3')?.holds).toEqual(['TST-4'])
  expect(map.boxes.find(({ id }) => id === 'TST-699')?.waits).toEqual(['TST-698'])
})

test('a big piece shows its own longest chain, also if a longer one lies further away and is hidden', () => {
  // The view has 602 in one piece. They hang on one that the filter hides, and that leads over two
  // more to a chain that is longer than theirs.
  const mine = [...line(1, 8), ...Array.from({ length: 594 }, (_, i) => row(`TST-${String(i + 1_001)}`, [i === 0 ? 'TST-1' : i === 1 ? 'TST-1001' : 'TST-1002']))]
  mine[0] = row('TST-1', ['TST-9001'])
  const away = line(9_001, 9_012).map((one) => (one.id === 'TST-9001' ? { ...one, blocked_by: ['TST-9101'] } : one))
  const far = line(9_201, 9_230)
  const between = [row('TST-9101', ['TST-9102']), row('TST-9102', ['TST-9103']), row('TST-9103', ['TST-9201'])]
  const map = outline([...mine, ...away, ...between, ...far], mine, steps)
  // With the hidden one that they wait for.
  expect(map.cut).toEqual([603])
  expect(map.boxes.filter(({ isHidden }) => !isHidden).map(({ id }) => id)).toEqual(ids(1, 2, 3, 4, 5, 6, 7, 8, 1_001, 1_002))
  expect(map.boxes.filter(({ more }) => more > 0)).toMatchObject([{ id: 'TST-1002', step: null, isHidden: false, more: 592 }])
  // The far one is there too: it is the longest.
  expect(map.boxes.filter(({ step }) => step !== null)).toHaveLength(map.chain.ids.length)
})

test('it says with what the work can really begin: not with one that waits for a circle', () => {
  const ring = [row('TST-1', ['TST-2']), row('TST-2', ['TST-1'])]
  const held = [row('TST-3', ['TST-1']), row('TST-4', ['TST-3']), row('TST-5', ['TST-4'])]
  // The chain waits for the circle, and nothing else is there.
  const all = [...ring, ...held]
  expect(outline(all, all, steps)).toMatchObject({ chain: { ids: ids(3, 4, 5) }, heldBy: ids(1), begins: null })
  // Something else can begin. What waits for a circle as well can't follow it.
  const more = [...all, row('TST-7'), row('TST-8', ['TST-7']), row('TST-9', ['TST-7', 'TST-2']), row('TST-10')]
  const withMore = outline(more, more, steps)
  expect(withMore).toMatchObject({ chain: { ids: ids(3, 4, 5) }, heldBy: ids(1), begins: { id: 'TST-7', follow: 1 } })
  expect(withMore.boxes.filter(({ canBegin }) => canBegin).map(({ id }) => id)).toEqual(['TST-7'])
  expect(withMore.boxes.filter(({ blockedByCircle }) => blockedByCircle).map(({ id }) => id)).toEqual(ids(3, 4, 5, 9))
  // No chain at all, and still one can begin.
  const last = [...ring.slice(1), row('TST-1', ['TST-2', 'TST-6']), row('TST-6')]
  expect(outline(last, last, steps)).toMatchObject({ chain: { ids: [] }, heldBy: [], begins: { id: 'TST-6', follow: 0 } })
  expect(outline(ring, ring, steps).begins).toBeNull()
})
