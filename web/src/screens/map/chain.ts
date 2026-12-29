import { daysTo } from '../../parts/days.ts'
import { around, circles, inOrder, linked, type Linked, type LinkedRow } from './links.ts'

/** What makes a chain long: how many issues it has, or how many days they are planned for. */
export type Measure = 'steps' | 'days'

export interface Chain {
  /** The first one waits for nothing, and each other one for the one before it. */
  ids: string[]
  length: number
  /** In days: how many of them have no start or no due date, and count as one day. */
  undated: number
}

const noChain: Chain = { ids: [], length: 0, undated: 0 }

/** The longest chain of issues that wait for each other. It is looked for among all unfinished
    issues that hang together with one that shows: a chain with a hole would lie. Whoever waits in
    a circle is in no chain, because nobody there can begin. */
export function chain(all: readonly LinkedRow[], shown: readonly LinkedRow[], measure: Measure): Chain {
  return chainIn(linked(all), shown.map(({ id }) => id), measure)
}

export function chainIn(ties: Linked, shown: readonly string[], measure: Measure, inCircles = circles(ties)): Chain {
  const { rows, before, after } = ties
  const free = around(ties, shown.filter((id) => rows.has(id)))
  for (const id of inCircles.flat()) free.delete(id)
  const nextOf = (id: string) => (after.get(id) ?? []).filter((one) => free.has(one))
  const beforeOf = (id: string) => (before.get(id) ?? []).filter((one) => free.has(one))

  // From the ends to the beginnings: how long the longest way from here on is, and where it goes.
  const left = new Map([...free].map((id) => [id, nextOf(id).length]))
  const best = new Map<string, { length: number; next: string | null }>()
  const ready = [...free].filter((id) => left.get(id) === 0)
  for (const id of ready) {
    let next: string | null = null
    let onward = 0
    // They come by their numbers, so of two that are as long the lower one stays.
    for (const one of nextOf(id)) {
      const its = best.get(one)?.length ?? 0
      if (its > onward) [next, onward] = [one, its]
    }
    best.set(id, { next, length: onward + weight(rows.get(id), measure) })
    for (const one of beforeOf(id)) {
      const still = (left.get(one) ?? 0) - 1
      left.set(one, still)
      if (still === 0) ready.push(one)
    }
  }

  let first: string | null = null
  const isBetter = (id: string, than: string) =>
    (best.get(id)?.length ?? 0) - (best.get(than)?.length ?? 0) || urgency(rows.get(than)) - urgency(rows.get(id)) || inOrder(than, id)
  // One issue alone is no chain, however long it takes.
  for (const [id, { next }] of best) if (next !== null && (first === null || isBetter(id, first) > 0)) first = id
  if (first === null) return noChain
  const ids: string[] = []
  for (let at: string | null | undefined = first; at != null; at = best.get(at)?.next) ids.push(at)
  return {
    ids,
    length: best.get(first)?.length ?? 0,
    undated: measure === 'days' ? ids.filter((id) => daysOf(rows.get(id)) === null).length : 0,
  }
}

/** 1 is urgent, and none comes after low. */
function urgency(row: LinkedRow | undefined): number {
  return row?.priority ? row.priority : Number.MAX_SAFE_INTEGER
}

/** From its start to the day it is due, both included. `null` without both. */
function daysOf(row: LinkedRow | undefined): number | null {
  if (!row?.starts_on || !row.due_on) return null
  return Math.max(1, daysTo(row.due_on, row.starts_on) + 1)
}

function weight(row: LinkedRow | undefined, measure: Measure): number {
  return measure === 'days' ? (daysOf(row) ?? 1) : 1
}
