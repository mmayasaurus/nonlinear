import type { Knot } from './links.ts'
import type { Outline, Wanted } from './outline.ts'
import type { Places } from './places.ts'

/** What the page asks its worker. */
export interface Asked {
  /** Each question has the next one. */
  number: number
  all: readonly Knot[]
  /** Those that the view lets through. */
  shown: readonly Pick<Knot, 'id'>[]
  wanted: Wanted
}

export interface Answer {
  number: number
  map: Outline
  places: Places
}

/** As much of the rows as the worker needs, or the ones of before if that is all the same: nobody
    works out a map anew because somebody wrote a comment. */
export function knotsOf(rows: readonly Knot[], before: readonly Knot[]): readonly Knot[] {
  const now = rows.map(({ id, status_kind, priority, due_on, starts_on = null, blocked_by = [] }): Knot => ({ id, status_kind, priority, due_on, starts_on, blocked_by }))
  const isSame = now.length === before.length && now.every((one, i) => {
    const old = before[i]
    return old !== undefined && one.id === old.id && one.status_kind === old.status_kind && one.priority === old.priority &&
      one.due_on === old.due_on && one.starts_on === old.starts_on && one.blocked_by?.join() === old.blocked_by?.join()
  })
  return isSame ? before : now
}
