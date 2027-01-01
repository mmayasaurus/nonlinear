import { isKeyFor, type Does, type KeyPress } from '../../keys.ts'
import type { Place } from '../../store/store.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Group, OfStatus } from './arrange.ts'
import type { Known, SortBy, View } from './view.ts'

// A card that somebody holds, with the pointer or with the keys: with those for as long as ⌥ is
// held. Until it is let go nothing is changed. It stands where it is held, whatever agents do to it meanwhile, so it
// never jumps out of anybody's hand.

export interface Carried {
  /** As it was when it was picked up: that is what the owner saw. */
  row: IssueRow
  /** The cards picked up together, before any agent could move one of them. */
  together?: readonly IssueRow[]
  by: 'keys' | 'pointer'
  /** The column that it stands in, by the ID of the group. */
  to: string
  /** How many cards stand above it there. */
  at: number
}

/** The status that an issue gets in a column: the one of its own team. Nothing if its team has
    none there, or if the columns are no statuses. */
export function statusIn({ of }: Pick<Group, 'of'>, team: string, { teams }: Known): number | undefined {
  if (of.by !== 'status') return undefined
  const own = teams.find(({ prefix }) => prefix === team)?.statuses.map(({ id }) => id) ?? []
  return (of satisfies OfStatus).statuses.find((id) => own.includes(id))
}

/** Whether cards can be moved by hand: the columns have to be statuses. */
export const canCarry = ({ layout, groupBy }: View) => layout === 'board' && groupBy === 'status'

const orderLead: Record<Exclude<SortBy, 'hand'>, string> = {
  cycle: 'Cards are sorted by cycle.',
  estimate: 'Cards are sorted by estimate.',
  priority: 'The most urgent ones come first, so cards keep their places.',
  updated: 'The last changed ones come first, so cards keep their places.',
  created: 'The newest ones come first, so cards keep their places.',
  oldest: 'The oldest ones come first, so cards keep their places.',
  due: 'What is due soonest comes first, so cards keep their places.',
  title: 'Cards are in order by title, so they keep their places.',
  in_status: 'What has been in its status longest comes first, so cards keep their places.',
}

/** Why cards can't be reordered inside a column. Nothing when the order is by hand. */
export function orderWhy(sortBy: SortBy): string | undefined {
  return sortBy === 'hand' ? undefined : `${orderLead[sortBy] ?? 'Cards are sorted by a field.'} Choose “By hand” to change that.`
}

/** Picks a card up where it stands. */
export function pickUp(groups: readonly Group[], id: string, by: Carried['by'], chosen?: ReadonlySet<string>): Carried | null {
  for (const { id: to, rows } of groups) {
    const at = rows.findIndex((row) => row.id === id)
    const row = rows[at]
    if (row) {
      const together = chosen && chosen.size > 1 && chosen.has(id)
        ? groups.flatMap((group) => group.rows.filter((one) => chosen.has(one.id)))
        : undefined
      return { row, by, to, at, ...(together && { together }) }
    }
  }
  return null
}

/** The columns with the card where it is held. */
export function withCarried(groups: readonly Group[], carried: Carried | null): readonly Group[] {
  if (!carried) return groups
  const { id } = carried.row
  // What an agent changed on it shows already, as on any card.
  const now = groups.flatMap(({ rows }) => rows).find((row) => row.id === id) ?? carried.row
  return groups.map((group) => {
    const isThere = group.rows.some((row) => row.id === id)
    if (!isThere && group.id !== carried.to) return group
    const rows = group.rows.filter((row) => row.id !== id)
    if (group.id === carried.to) rows.splice(carried.at, 0, now)
    return { ...group, rows }
  })
}

export type Way = 'left' | 'right' | 'up' | 'down'

const moves = { left: 'move-left', right: 'move-right', up: 'move-up', down: 'move-down' } as const satisfies Record<Way, Does>
const ways = Object.keys(moves) as Way[]

/** Which way a key moves a card, if it is one of those that do. */
export const wayOf = (press: KeyPress): Way | undefined => ways.find((way) => isKeyFor(moves[way], press))

/** One step with an arrow key. Up and down only where the order is by hand: else the column
    decides by itself where a card stands. The same object if it can go no further. */
export function step(groups: readonly Group[], carried: Carried, way: Way, known: Known, isByHand: boolean): Carried {
  const { row, to, at } = carried
  const others = (group: Group) => group.rows.filter(({ id }) => id !== row.id).length
  const here = groups.findIndex(({ id }) => id === to)
  const column = groups[here]
  if (!column) return carried
  if (way === 'up' || way === 'down') {
    const next = Math.min(others(column), Math.max(0, at + (way === 'up' ? -1 : 1)))
    return isByHand && next !== at ? { ...carried, at: next } : carried
  }
  const beside = way === 'left' ? groups.slice(0, here).reverse() : groups.slice(here + 1)
  const next = beside.find((group) => statusIn(group, row.team, known) !== undefined)
  return next ? { ...carried, to: next.id, at: Math.min(at, others(next)) } : carried
}

/** What putting the card down there asks for. Nothing if it stands there already, or can't.
    `isByHand`: the view shows the order that is set by hand. Else the card goes to the top. */
export function putDown(groups: readonly Group[], { row, to, at }: Carried, known: Known, isByHand: boolean): Place | null {
  const column = groups.find(({ id }) => id === to)
  const status = column && statusIn(column, row.team, known)
  if (!column || status === undefined) return null
  return placeIn(column.rows, row, at, status, isByHand)
}

export function placeIn(rows: readonly IssueRow[], row: IssueRow, at: number, status: number, isByHand: boolean): Place | null {
  // Teams share a column, and each has an order of its own in it.
  const above = (rows: readonly IssueRow[]) => rows.findLast((one) => one.status === status)?.id ?? null
  const others = rows.filter(({ id }) => id !== row.id)
  const after = isByHand ? above(others.slice(0, at)) : null
  if (status === row.status) {
    const was = rows.findIndex(({ id }) => id === row.id)
    if (!isByHand || (was >= 0 && above(rows.slice(0, was)) === after)) return null
  }
  return { id: row.id, from: row.status, status, after, had: row.claim && { crew: row.claim.crew, since: row.claim.since } }
}
