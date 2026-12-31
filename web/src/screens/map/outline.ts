import { chainIn, urgency, type Chain, type Measure } from './chain.ts'
import { around, circles, inOrder, linked, type Knot, type Linked, type Tie } from './links.ts'
import { piecesIn } from './pieces.ts'

/** A piece with more issues than this is drawn in parts at first. The owner can have all of it. */
export const MANY = 500
/** So many steps around the longest chain are drawn then. */
const NEAR = 2

export interface Wanted {
  measure: Measure
  /** The boxes whose "31 more" was pressed. */
  opened: readonly string[]
  /** "Draw all of it" was pressed. */
  isAll: boolean
}

export interface Box {
  id: string
  /** Its place in the longest chain, from 1. */
  step: number | null
  /** The filter hides it. It is there because something of the view hangs on it. */
  isHidden: boolean
  /** How many hang on it that aren't drawn. */
  more: number
  /** When circles exist, this is the issue recommended to start with. */
  canBegin?: true
  /** Not inside a circle itself, but waiting on one. */
  blockedByCircle?: true
  /** For VoiceOver, including lines that aren't drawn. */
  waits: readonly string[]
  holds: readonly string[]
}

export interface Outline {
  /** By their numbers. */
  boxes: Box[]
  ties: (Tie & { isChain: boolean })[]
  chain: Chain
  /** What its length counts. Whoever asked for the other one sees this until that is there. */
  measure: Measure
  /** With what the work can really begin, and how many can follow, sooner or later, once that is
      finished: the first one of the chain. If that waits for a circle, another one that waits for
      nothing. `null` if there is none. */
  begins: { id: string; follow: number } | null
  /** Who in a circle holds up the first one of the chain. */
  heldBy: string[]
  circles: string[][]
  /** Of each piece that isn't drawn whole, how many hang together in it. */
  cut: number[]
  /** Sizes of pieces larger than `MANY`, even when `isAll` draws all of them. */
  big: number[]
  /** How many issues were added beyond the compact view by expanding `opened` boxes. */
  expanded: number
  /** How many of the view wait for nothing, and nothing waits for them. */
  alone: number
}

/** What a map has on it, without the places. */
export function outline(all: readonly Knot[], shown: readonly Pick<Knot, 'id'>[], { measure, opened, isAll }: Wanted): Outline {
  const ties = linked(all)
  const { rows, before, after } = ties
  const inView = new Set(shown.map(({ id }) => id).filter((id) => rows.has(id)))
  const inCircles = circles(ties)
  const chain = chainIn(ties, [...inView], measure, inCircles)
  const isTied = (id: string) => before.has(id) || after.has(id)

  const pieces = piecesIn(ties, [...around(ties, [...inView].filter(isTied), 1), ...chain.ids])
  const drawn = new Set<string>()
  const more = new Map<string, number>()
  const cut: number[] = []
  const big: number[] = []
  let expanded = 0
  for (const piece of pieces) {
    if (piece.length > MANY) big.push(piece.length)
    if (isAll || piece.length <= MANY) {
      for (const id of piece) drawn.add(id)
      continue
    }
    const its = new Set(piece)
    const isIts = (id: string) => its.has(id)
    const core = chain.ids.some(isIts) ? chain.ids : longestOf(piece)
    const near = around(ties, core, NEAR, isIts)
    // What isn't drawn, as far as it hangs together without a drawn issue between.
    const away = piecesAway(piece.filter((id) => !near.has(id)))
    const beforeOpen = near.size
    for (const id of opened) for (const hangs of awayFrom(id, near, away)) for (const one of hangs) near.add(one)
    expanded += near.size - beforeOpen
    if (near.size < piece.length) cut.push(piece.length)
    for (const id of near) {
      drawn.add(id)
      const count = awayFrom(id, near, away).reduce((sum, hangs) => sum + hangs.size, 0)
      if (count > 0) more.set(id, count)
    }
  }

  function longestOf(piece: readonly string[]): string[] {
    // Only the lines within the piece: past what is hidden they could lead to a longer chain that is
    // no part of it, and then nothing of the piece would be near.
    const its = new Set(piece)
    const within = (all: Linked['before']) => new Map(piece.map((id) => [id, (all.get(id) ?? []).filter((one) => its.has(one))]))
    const { ids } = chainIn({ rows: new Map([...rows].filter(([id]) => its.has(id))), before: within(before), after: within(after) }, piece, measure, inCircles)
    // Nothing but a circle: it begins anywhere.
    return ids.length > 0 ? ids : piece.slice(0, 1)
  }
  function piecesAway(ids: readonly string[]): Map<string, Set<string>> {
    const counts = new Set(ids)
    const found = new Map<string, Set<string>>()
    for (const id of ids) {
      if (found.has(id)) continue
      const its = around(ties, [id], Infinity, (one) => counts.has(one))
      for (const one of its) found.set(one, its)
    }
    return found
  }
  /** The parts that hang on this box and aren't drawn. */
  function awayFrom(id: string, near: ReadonlySet<string>, away: ReadonlyMap<string, Set<string>>): Set<string>[] {
    if (!near.has(id)) return []
    const parts = [...(before.get(id) ?? []), ...(after.get(id) ?? [])].flatMap((one) => (near.has(one) ? [] : (away.get(one) ?? [])))
    return [...new Set(parts)]
  }

  const steps = new Map(chain.ids.map((id, i) => [id, i + 1]))
  const ids = [...drawn].sort(inOrder)
  const itsCircles = inCircles.filter((circle) => circle.some((id) => pieces.some((piece) => piece.includes(id)) || inView.has(id)))
  const inCircleSet = new Set(itsCircles.flat())
  const [first] = chain.ids
  /** All that can't begin before a circle is gone. */
  const stopped = following(inCircles.flat(), after)
  const follow = (id: string) => [...following([id], after)].filter((one) => !stopped.has(one)).length - 1
  function beginning(): Outline['begins'] {
    if (first !== undefined && !stopped.has(first)) return { id: first, follow: follow(first) }
    return ids.filter((id) => !before.has(id)).map((id) => ({ id, follow: follow(id) }))
      .sort((one, other) => other.follow - one.follow || urgency(rows.get(one.id)) - urgency(rows.get(other.id)) || inOrder(one.id, other.id))[0] ?? null
  }
  const begins = beginning()
  return {
    boxes: ids.map((id) => ({
      id, step: steps.get(id) ?? null, isHidden: !inView.has(id), more: more.get(id) ?? 0,
      ...(itsCircles.length > 0 && begins?.id === id && { canBegin: true as const }),
      ...(stopped.has(id) && !inCircleSet.has(id) && { blockedByCircle: true as const }),
      waits: before.get(id) ?? [], holds: after.get(id) ?? [],
    })),
    ties: ids.flatMap((from) => (after.get(from) ?? []).filter((to) => drawn.has(to)).map((to) => ({
      from, to, isChain: steps.has(from) && steps.get(to) === (steps.get(from) ?? 0) + 1,
    }))),
    chain,
    measure,
    begins,
    heldBy: first !== undefined && stopped.has(first) ? (before.get(first) ?? []).filter((id) => stopped.has(id)) : [],
    circles: itsCircles,
    cut,
    big,
    expanded,
    alone: [...inView].filter((id) => !isTied(id)).length,
  }
}

/** These, and all that wait for one of them, or for one that waits for it. */
function following(these: readonly string[], after: Linked['after']): Set<string> {
  const seen = new Set(these)
  // A Set goes on to what was put into it meanwhile.
  for (const id of seen) for (const next of after.get(id) ?? []) seen.add(next)
  return seen
}
