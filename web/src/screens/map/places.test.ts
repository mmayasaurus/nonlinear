import { expect, test } from 'vitest'
import { linkedRows, manyLinked } from '../../gallery/map-samples.ts'
import type { LinkedRow } from './links.ts'
import { line, row } from './made-rows.ts'
import { outline } from './outline.ts'
import { HIGH, placed, type Places } from './places.ts'

const steps = { measure: 'steps', opened: [], isAll: true } as const
const of = (rows: readonly LinkedRow[]) => {
  const map = outline(rows, rows, steps)
  return { map, places: placed(map) }
}
const at = (places: Places, id: string) => {
  const box = places.boxes.find((one) => one.id === id)
  if (!box) throw new Error(`${id} has no place.`)
  return box
}
/** The boxes that lie on each other. Sorted, so that thousands of them take no time. */
function clashes({ boxes, size }: Places): string[] {
  const byX = [...boxes].sort((one, other) => one.x - other.x)
  return byX.flatMap((one, i) => {
    const found: string[] = []
    for (const other of byX.slice(i + 1)) {
      if (other.x >= one.x + size.wide) break
      if (Math.abs(other.y - one.y) < HIGH) found.push(`${one.id} ${other.id}`)
    }
    return found
  })
}

test('what waits stands to the right of what holds it up, and nothing lies on anything', () => {
  const { map, places } = of(linkedRows)
  expect(places.boxes).toHaveLength(map.boxes.length)
  for (const { from, to } of map.ties) expect(at(places, to).x, `${from} ${to}`).toBeGreaterThan(at(places, from).x)
  expect(clashes(places)).toEqual([])
  expect(Math.min(...places.boxes.map(({ x }) => x))).toBe(0)
  expect(Math.min(...places.boxes.map(({ y }) => y))).toBe(0)
})

test('the piece with the longest chain is the first, and the boxes come in the order in which one reads them', () => {
  const rows = [...line(1, 3), ...Array.from({ length: 6 }, (_, i) => row(`TST-${String(i + 11)}`, i === 0 ? [] : ['TST-11']))]
  const { places } = of(rows)
  expect(at(places, 'TST-1')).toMatchObject({ x: 0, piece: 0 })
  const order = places.boxes.map(({ piece, x, y }) => [piece, x, y] as const)
  expect(order).toEqual([...order].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]))
})

test('a line that passes a column knows where, so that it doesn’t run behind the boxes there', () => {
  const rows = [...line(1, 4), row('TST-5', ['TST-1', 'TST-4'])]
  const { places } = of(rows)
  const way = places.ways['TST-1 TST-5'] ?? []
  expect(way).toHaveLength(3)
  for (const { x, y } of way) {
    for (const box of places.boxes) {
      const isIn = x > box.x && x < box.x + places.size.wide && y > box.y && y < box.y + HIGH
      expect(isIn, `${String(x)} ${String(y)} in ${box.id}`).toBe(false)
    }
  }
  expect(places.ways['TST-1 TST-2']).toBeUndefined()
})

test('several lines to one box arrive apart, in the order in which they come, and the chain in the middle', () => {
  const { places } = of(linkedRows)
  // OTH-12 stands above TST-34, and that one is in the chain.
  expect(places.ends['TST-34 TST-35']).toBeUndefined()
  expect(places.ends['OTH-12 TST-35']).toBeLessThan(-10)
  const two = [places.ends['TST-17 TST-25'] ?? 0, places.ends['TST-15 TST-25'] ?? 0]
  expect(two[0]).toBe(-(two[1] ?? 0))
  expect(at(places, 'TST-17').y < at(places, 'TST-15').y).toBe((two[0] ?? 0) < 0)
  // Alone it comes to the middle, and a hundred of them stay on the box.
  expect(places.ends['TST-21 TST-33']).toBeUndefined()
  const many = [row('TST-1', Array.from({ length: 100 }, (_, i) => `TST-${String(i + 2)}`)), ...Array.from({ length: 100 }, (_, i) => row(`TST-${String(i + 2)}`))]
  for (const end of Object.values(of(many).places.ends)) expect(Math.abs(end)).toBeLessThan(HIGH / 2 - 8)
})

test('a circle has places too, and so has an issue that waits for itself', () => {
  const rows = [row('TST-1', ['TST-3']), row('TST-2', ['TST-1']), row('TST-3', ['TST-2']), row('TST-4', ['TST-4', 'TST-3'])]
  const { places } = of(rows)
  expect(places.boxes).toHaveLength(4)
  expect(clashes(places)).toEqual([])
})

test('what is too much for dagre is placed all the same: a chain of 5,000, and a circle of as many', () => {
  const rows = line(1, 5_000)
  const { places } = of(rows)
  expect(places.boxes).toHaveLength(5_000)
  expect(at(places, 'TST-5000').x).toBeGreaterThan(at(places, 'TST-4999').x)
  expect(clashes(places)).toEqual([])
  rows[0] = row('TST-1', ['TST-5000'])
  expect(of(rows).places.boxes).toHaveLength(5_000)
})

test('thousands of small pieces stand beside each other and not all below each other', () => {
  const { map, places } = of(manyLinked(5_000, 3_000))
  expect(places.boxes).toHaveLength(map.boxes.length)
  expect(clashes(places)).toEqual([])
  const [wide, high] = [Math.max(...places.boxes.map(({ x }) => x)), Math.max(...places.boxes.map(({ y }) => y))]
  expect(high / wide).toBeLessThan(3)
  expect(wide / high).toBeLessThan(3)
}, 30_000)

test('a map that is too big to be drawn whole has the narrower boxes of its drawing', () => {
  const rows = line(1, 520)
  rows.push(...Array.from({ length: 30 }, (_, i) => row(`TST-${String(i + 1_001)}`, [i === 0 ? 'TST-400' : `TST-${String(i + 1_000)}`])))
  const places = placed(outline(rows, rows, { ...steps, isAll: false }))
  expect(places.size).toEqual({ wide: 176, aside: 40 })
  expect(at(places, 'TST-2').x - at(places, 'TST-1').x).toBe(216)
  expect(clashes(places)).toEqual([])
  expect(of(rows).places.size.wide).toBe(190)
})
