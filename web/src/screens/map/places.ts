import { Graph, layout } from '@dagrejs/dagre'
import { inOrder, type Tie } from './links.ts'
import type { Outline } from './outline.ts'
import type { Placed } from './ways.ts'

// Where the boxes of a map stand. It runs in a worker: for 500 issues that hang together dagre
// takes about half a second.

/** The size of a box, as map.css has it. */
export const HIGH = 98
/** How wide a box is, and how much is between two columns. */
export interface Size {
  wide: number
  aside: number
}
/** Of a map that is drawn whole, and of one that is too big for that: five steps of that one and
    "6 more" stand beside each other in a usual window. */
const [WHOLE, CUT]: readonly [Size, Size] = [{ wide: 190, aside: 46 }, { wide: 176, aside: 40 }]
/** Between two boxes of a column. A step stands over the edge of its box, and "31 more" below it. */
export const BELOW = 30
/** Between two pieces below each other. */
const APART = 54
/** A piece with more boxes than this gets its places in a simpler way. dagre takes two seconds for
    so many, and it calls itself: from about a thousand steps in one chain on it fails. */
const MOST = 1_000
/** At least so wide are the pieces beside each other, in columns: what a window shows. */
const LEAST = 5

export interface Point {
  x: number
  y: number
}

export interface Places {
  size: Size
  /** Piece by piece, column by column, from the top down. */
  boxes: Placed[]
  /** Of a line that passes columns on its way, where it does: `ways['TST-1 TST-5']`. */
  ways: Record<string, Point[]>
  /** Where several lines come to one box: how far from its middle this one arrives. */
  ends: Record<string, number>
}

export const wayOf = ({ from, to }: Tie) => `${from} ${to}`

/** One piece by itself, from 0 and 0. */
interface Laid {
  at: Map<string, Point>
  ways: Map<string, Point[]>
  wide: number
  high: number
}

export function placed({ boxes, ties, chain, cut }: Outline): Places {
  const size = cut.length > 0 ? CUT : WHOLE
  const pieces = apart(boxes.map(({ id }) => id), ties)
  // The longest chain is what one looks for, so its piece comes first. Then the biggest.
  const [first] = chain.ids
  pieces.sort((one, other) => Number(first !== undefined && other.ids.includes(first)) - Number(first !== undefined && one.ids.includes(first)) || other.ids.length - one.ids.length || inOrder(one.ids[0] ?? '', other.ids[0] ?? ''))
  const laid = pieces.map(({ ids, ties: its }) => lay(ids, its, size))
  const corners = beside(laid, size)
  const all: Placed[] = []
  const ways: Record<string, Point[]> = {}
  laid.forEach((piece, i) => {
    const { x: dx, y: dy } = corners[i] ?? { x: 0, y: 0 }
    const its = [...piece.at].map(([id, { x, y }]) => ({ id, x: x + dx, y: y + dy, piece: i }))
    all.push(...its.sort((one, other) => one.x - other.x || one.y - other.y))
    for (const [tie, points] of piece.ways) ways[tie] = points.map(({ x, y }) => ({ x: x + dx, y: y + dy }))
  })
  return { size, boxes: all, ways, ends: endsOf(ties, all) }
}

/** Between two lines that come to the same box, if there is room, and how far the last one may be
    from the middle. */
const [BETWEEN, FURTHEST] = [22, HIGH / 2 - 12]

function endsOf(ties: Outline['ties'], boxes: readonly Placed[]): Record<string, number> {
  const high = new Map(boxes.map(({ id, y }) => [id, y]))
  const into = new Map<string, Outline['ties']>()
  for (const tie of ties) if (tie.from !== tie.to) into.set(tie.to, [...(into.get(tie.to) ?? []), tie])
  const ends: Record<string, number> = {}
  for (const its of into.values()) {
    if (its.length < 2) continue
    its.sort((one, other) => (high.get(one.from) ?? 0) - (high.get(other.from) ?? 0) || inOrder(one.from, other.from))
    // The chain keeps the middle, and the others are above and below it.
    const chain = its.findIndex(({ isChain }) => isChain)
    const middle = chain >= 0 ? chain : (its.length - 1) / 2
    const step = Math.min(BETWEEN, FURTHEST / Math.max(middle, its.length - 1 - middle))
    its.forEach((tie, i) => { if (i !== middle) ends[wayOf(tie)] = Math.round((i - middle) * step) })
  }
  return ends
}

/** What hangs together among what is drawn. */
function apart(ids: readonly string[], ties: readonly Tie[]): { ids: string[]; ties: Tie[] }[] {
  const near = new Map<string, string[]>(ids.map((id) => [id, []]))
  for (const { from, to } of ties) {
    near.get(from)?.push(to)
    near.get(to)?.push(from)
  }
  const pieceOf = new Map<string, { ids: string[]; ties: Tie[] }>()
  const all: { ids: string[]; ties: Tie[] }[] = []
  for (const id of ids) {
    if (pieceOf.has(id)) continue
    const piece = { ids: [id], ties: [] }
    all.push(piece)
    pieceOf.set(id, piece)
    // A list goes on to what was put into it meanwhile.
    for (const one of piece.ids) {
      for (const next of near.get(one) ?? []) {
        if (pieceOf.has(next)) continue
        pieceOf.set(next, piece)
        piece.ids.push(next)
      }
    }
  }
  for (const tie of ties) pieceOf.get(tie.from)?.ties.push(tie)
  return all
}

function lay(ids: readonly string[], ties: readonly Tie[], size: Size): Laid {
  // An issue that waits for itself has no line that goes anywhere.
  const real = ties.filter(({ from, to }) => from !== to)
  if (ids.length > MOST) return simply(ids, real, size)
  try {
    return byDagre(ids, real, size)
  } catch {
    // Its stack was full: a long chain with much hanging on it.
    return simply(ids, real, size)
  }
}

function byDagre(ids: readonly string[], ties: readonly Tie[], { wide, aside }: Size): Laid {
  const graph = new Graph()
  graph.setGraph({ rankdir: 'LR', ranksep: aside, nodesep: BELOW, edgesep: BELOW / 2 })
  graph.setDefaultEdgeLabel(() => ({}))
  for (const id of ids) graph.setNode(id, { width: wide, height: HIGH })
  for (const { from, to } of ties) graph.setEdge(from, to)
  layout(graph)
  const middles = new Map(ids.map((id) => [id, graph.node(id) as Point]))
  const left = Math.min(...[...middles.values()].map(({ x }) => x)) - wide / 2
  const top = Math.min(...[...middles.values()].map(({ y }) => y)) - HIGH / 2
  const at = new Map([...middles].map(([id, { x, y }]) => [id, { x: Math.round(x - wide / 2 - left), y: Math.round(y - HIGH / 2 - top) }]))
  const ways = new Map<string, Point[]>()
  for (const tie of ties) {
    const { points = [] } = graph.edge(tie.from, tie.to) as { points?: Point[] }
    // Its first and last point are at the boxes. Between them it has one in each gap and one in
    // each column that it passes, one after the other.
    const passed = points.slice(1, -1).filter((_, i) => i % 2 === 1)
    if (passed.length > 0) ways.set(wayOf(tie), passed.map(({ x, y }) => ({ x: Math.round(x - left), y: Math.round(y - top) })))
  }
  return { at, ways, ...sizeOf(at, wide) }
}

/** Without dagre: each issue as many columns to the right as there are steps before it, and in its
    column beside what holds it up. */
function simply(ids: readonly string[], ties: readonly Tie[], { wide, aside }: Size): Laid {
  const [before, after] = [new Map<string, string[]>(), new Map<string, string[]>()]
  for (const { from, to } of ties) {
    before.set(to, [...(before.get(to) ?? []), from])
    after.set(from, [...(after.get(from) ?? []), to])
  }
  const column = new Map<string, number>()
  const left = new Map(ids.map((id) => [id, before.get(id)?.length ?? 0]))
  const ready = ids.filter((id) => left.get(id) === 0)
  let waiting = 0
  for (let i = 0; column.size < ids.length; i++) {
    let id = ready[i]
    if (id === undefined) {
      // All that are left wait in a circle, or for one. The next of them begins.
      while (column.has(ids[waiting] ?? '')) waiting++
      id = ids[waiting] ?? ''
      ready.push(id)
    }
    if (column.has(id)) continue
    column.set(id, Math.max(-1, ...(before.get(id) ?? []).map((one) => column.get(one) ?? -1)) + 1)
    for (const next of after.get(id) ?? []) {
      const still = (left.get(next) ?? 0) - 1
      left.set(next, still)
      if (still === 0) ready.push(next)
    }
  }
  const columns: string[][] = []
  for (const [id, i] of column) (columns[i] ??= []).push(id)
  const at = new Map<string, Point>()
  columns.forEach((its, i) => {
    const wanted = new Map(its.map((id) => {
      const ys = (before.get(id) ?? []).flatMap((one) => at.get(one)?.y ?? [])
      return [id, ys.length === 0 ? 0 : ys.reduce((sum, y) => sum + y, 0) / ys.length]
    }))
    let free = 0
    for (const id of its.sort((one, other) => (wanted.get(one) ?? 0) - (wanted.get(other) ?? 0) || inOrder(one, other))) {
      at.set(id, { x: i * (wide + aside), y: free })
      free += HIGH + BELOW
    }
  })
  return { at, ways: new Map(), ...sizeOf(at, wide) }
}

function sizeOf(at: ReadonlyMap<string, Point>, box: number): { wide: number; high: number } {
  let [wide, high] = [0, 0]
  for (const { x, y } of at.values()) [wide, high] = [Math.max(wide, x + box), Math.max(high, y + HIGH)]
  return { wide, high }
}

/** The left upper corner of each piece: beside each other as long as there is room, then below.
    The columns of all of them stand below each other. */
function beside(pieces: readonly Laid[], size: Size): Point[] {
  const { aside } = size
  const column = size.wide + aside
  const area = pieces.reduce((sum, { wide, high }) => sum + (wide + aside) * (high + APART), 0)
  const room = Math.max(LEAST * column, ...pieces.map(({ wide }) => wide + aside), Math.sqrt(area * 1.6))
  let [x, y, row] = [0, 0, 0]
  return pieces.map(({ wide, high }) => {
    if (x > 0 && x + wide + aside > room + 1) [x, y, row] = [0, y + row + APART, 0]
    const corner = { x, y }
    x += Math.ceil((wide + aside) / column) * column
    row = Math.max(row, high)
    return corner
  })
}
