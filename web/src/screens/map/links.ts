import type { IssueRow } from '../../wire/IssueRow.ts'
import { finishes } from '../issues/finishes.ts'

// What waits for what, as numbers and lists. All of it is plain arithmetic without a page, and
// none of it calls itself: a chain of 5,000 issues would be too deep for that.

/** An issue with what it waits for. The core doesn't send these two yet. */
export type LinkedRow = IssueRow & {
  /** Every issue that has to be finished first, finished ones too. */
  blocked_by?: readonly string[]
  starts_on?: string | null
}

/** As much of an issue as the arithmetic needs. */
export type Knot = Pick<LinkedRow, 'id' | 'status_kind' | 'priority' | 'due_on' | 'starts_on' | 'blocked_by'>

/** A line of the map: `to` waits for `from`, so it goes the way that the work goes. */
export interface Tie {
  from: string
  to: string
}

/** The unfinished issues and the lines between them. A finished one holds nothing up. */
export interface Linked {
  rows: ReadonlyMap<string, Knot>
  /** What an issue waits for. */
  before: ReadonlyMap<string, readonly string[]>
  /** What waits for it. */
  after: ReadonlyMap<string, readonly string[]>
}

const numberOf = (id: string) => Number(id.slice(id.lastIndexOf('-') + 1))

/** The lower number first, and of two teams with the same number the one by its letters. */
export function inOrder(one: string, other: string): number {
  return numberOf(one) - numberOf(other) || (one < other ? -1 : one > other ? 1 : 0)
}

export function linked(all: readonly Knot[]): Linked {
  const rows = new Map(all.filter(({ status_kind }) => !finishes(status_kind)).map((row) => [row.id, row]))
  const before = new Map<string, string[]>()
  const after = new Map<string, string[]>()
  for (const { id, blocked_by = [] } of rows.values()) {
    for (const from of new Set(blocked_by)) {
      if (!rows.has(from)) continue
      put(before, id, from)
      put(after, from, id)
    }
  }
  for (const ties of [before, after]) for (const ids of ties.values()) ids.sort(inOrder)
  return { rows, before, after }
}

function put(ties: Map<string, string[]>, id: string, other: string) {
  const its = ties.get(id)
  if (its) its.push(other)
  else ties.set(id, [other])
}

/** All that can be reached from these, them too, as far as `goesOn` says, in so many steps at
    most. Along the lines and against them. */
export function around({ before, after }: Linked, from: Iterable<string>, most = Infinity, goesOn: (id: string) => boolean = () => true): Set<string> {
  const seen = new Set(from)
  let edge = [...seen]
  for (let step = 0; step < most && edge.length > 0; step++) {
    const next: string[] = []
    for (const id of edge) {
      for (const one of [...(before.get(id) ?? []), ...(after.get(id) ?? [])]) {
        if (seen.has(one) || !goesOn(one)) continue
        seen.add(one)
        next.push(one)
      }
    }
    edge = next
  }
  return seen
}

/** The issues that wait for each other in a circle, each circle once. The core refuses to make
    one, but what was brought over from elsewhere can have some. Each issue gets a number when it is
    first met, and `low` is the lowest one that it leads back to. If that is its own, all that was
    met since and isn't in another circle belongs to its circle. */
export function circles({ rows, after }: Linked): string[][] {
  const number = new Map<string, number>()
  const low = new Map<string, number>()
  const open: string[] = []
  const isOpen = new Set<string>()
  const found: string[][] = []
  const begin = (id: string) => {
    number.set(id, number.size)
    low.set(id, number.size - 1)
    open.push(id)
    isOpen.add(id)
    return { id, next: 0 }
  }
  const lower = (id: string, to: number) => {
    low.set(id, Math.min(low.get(id) ?? to, to))
  }
  for (const start of rows.keys()) {
    if (number.has(start)) continue
    const way = [begin(start)]
    for (let at = way.at(-1); at; at = way.at(-1)) {
      const to = after.get(at.id)?.[at.next++]
      if (to !== undefined) {
        if (!number.has(to)) way.push(begin(to))
        else if (isOpen.has(to)) lower(at.id, number.get(to) ?? 0)
        continue
      }
      way.pop()
      const back = way.at(-1)
      if (back) lower(back.id, low.get(at.id) ?? 0)
      if (low.get(at.id) !== number.get(at.id)) continue
      const its = open.splice(open.lastIndexOf(at.id))
      for (const one of its) isOpen.delete(one)
      if (its.length > 1 || after.get(at.id)?.includes(at.id)) found.push(its.sort(inOrder))
    }
  }
  return found.sort(([one = ''], [other = '']) => inOrder(one, other))
}

/** Why this line can't be drawn, or `null` if it can. The words are those of `insert_relation` and
    `Tie::between` in crates/core/src/relations.rs, which has the last word: here they are known
    before the line is let go. Like there, finished issues count too. */
export function circleMade(all: readonly Pick<Knot, 'id' | 'blocked_by'>[], { from, to }: Tie): string | null {
  if (from === to) return `${from} can't block itself.`
  const after = new Map<string, string[]>()
  for (const { id, blocked_by = [] } of all) for (const one of blocked_by) put(after, one, id)
  const cameFrom = new Map<string, string | null>([[to, null]])
  // A Map goes on to what was put into it meanwhile.
  for (const id of cameFrom.keys()) {
    if (id === from) break
    for (const next of (after.get(id) ?? []).sort(inOrder)) if (!cameFrom.has(next)) cameFrom.set(next, id)
  }
  if (!cameFrom.has(from)) return null
  const way: string[] = []
  for (let at: string | null | undefined = from; at !== to && at != null; at = cameFrom.get(at)) way.push(at)
  return `That would make a circle: ${from} blocks ${to}${way.reverse().map((id) => `, which blocks ${id}`).join('')}.`
}
