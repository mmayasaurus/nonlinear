import { arrange, type Group } from '../issues/arrange.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { isOwn, type Known, type OwnBy, type SortBy, type View } from '../issues/view.ts'

// Which rows stand where, and where the keyboard goes from a cell. Nothing in here is drawn.

/** What a person chose for the columns of a table. It is kept with the view of its place. */
export interface TableChoice {
  /** The IDs from left to right, after the ID of the issue and its title. Without them the usual
      ones show, and a small window usually has fewer. */
  columns?: readonly string[]
  /** The fields of the owner's own that were left out when somebody chose. A field that is in
      neither list was made later. */
  hidden?: readonly string[]
  /** In pixels, by the ID of a column, of those that somebody changed. */
  widths?: Readonly<Partial<Record<string, number>>>
  /** Without it the order of the view counts. */
  sort?: Sort
}
export interface Sort {
  /** The ID of a column. */
  by: string
  /** The last one first. What is empty is at the end in both directions. */
  isDown: boolean
}

/** The order of a list that a heading stands for. A list has the newest first. */
const asInAList: Record<Exclude<SortBy, 'hand' | 'cycle' | OwnBy>, Sort> = {
  priority: { by: 'priority', isDown: false },
  due: { by: 'due', isDown: false },
  title: { by: 'title', isDown: false },
  updated: { by: 'updated', isDown: true },
  created: { by: 'created', isDown: true },
  oldest: { by: 'created', isDown: false },
  in_status: { by: 'in_status', isDown: true },
  estimate: { by: 'estimate', isDown: true },
}

/** Which heading says that the rows go by it. */
export function sortShown(sortBy: SortBy, { sort }: TableChoice): Sort | undefined {
  if (sort || sortBy === 'hand' || sortBy === 'cycle') return sort
  return isOwn(sortBy) ? { by: sortBy, isDown: false } : asInAList[sortBy]
}

/** The same order as one of a list, if there is one. It stays then when somebody goes on to
    the list or the board. */
export function sortInAList(sort: Sort): SortBy | undefined {
  if (isOwn(sort.by) && !sort.isDown) return sort.by
  const all = Object.entries(asInAList) as [SortBy, Sort][]
  return all.find(([, { by, isDown }]) => by === sort.by && isDown === sort.isDown)?.[0]
}

/** Goes by the order of the view again. */
export function withoutSort({ columns, hidden, widths }: TableChoice): TableChoice {
  return { ...(columns && { columns }), ...(hidden && { hidden }), ...(widths && { widths }) }
}

/** An issue that is stuck stands with the others of its status, and its cell says that it is
    stuck. A list has a group of its own for those. */
export function withStuckInPlace(groups: readonly Group[], view: View, today: string, known: Known): Group[] {
  if (!groups.some(({ of }) => of.by === 'stuck')) return [...groups]
  const all = new Map(groups.flatMap(({ rows }) => rows.map((row) => [row.id, row])))
  const plain = [...all.values()].map((row) => (row.flags.includes('stuck') ? { ...row, flags: row.flags.filter((flag) => flag !== 'stuck') } : row))
  // They went through the filter already, and that may have asked for what is stuck.
  return arrange(plain, { ...view, filter: [], finished: 'all', layout: 'list' }, today, known)
    .map((group) => ({ ...group, rows: group.rows.map((row) => all.get(row.id) ?? row) }))
}

/** Compares two issues by a column, the smaller one first. `isEmpty` says which have nothing. */
export interface Compare {
  of: (one: IssueRow, other: IssueRow) => number
  isEmpty: (row: IssueRow) => boolean
}

/** Those that are alike keep the order that they had. */
export function sorted(groups: readonly Group[], { of, isEmpty }: Compare, isDown: boolean): Group[] {
  const by = (one: IssueRow, other: IssueRow) => {
    const [a, b] = [isEmpty(one), isEmpty(other)]
    if (a || b) return Number(a) - Number(b)
    return isDown ? of(other, one) : of(one, other)
  }
  return groups.map((group) => ({ ...group, rows: [...group.rows].sort(by) }))
}

/** Where a row stood when somebody opened a cell of it. */
export interface Held {
  id: string
  group: Omit<Group, 'rows'>
  /** The issues of that group above it, the nearest first. */
  above: readonly string[]
  /** The groups before that one, the nearest first. */
  after: readonly string[]
  /** The groups after that one, the nearest first. */
  below: readonly string[]
}

export function heldAt(groups: readonly Group[], id: string): Held | null {
  const at = groups.findIndex(({ rows }) => rows.some((row) => row.id === id))
  const group = groups[at]
  if (!group) return null
  const ids = group.rows.map((row) => row.id)
  return {
    id,
    group: { id: group.id, of: group.of },
    above: ids.slice(0, ids.indexOf(id)).reverse(),
    after: groups.slice(0, at).map((one) => one.id).reverse(),
    below: groups.slice(at + 1).map((one) => one.id),
  }
}

/** The row stays where it was as long as a cell of it is open, whatever it is sorted or
    filtered by now. The others go where they belong. `rows`: all there are, with what they say
    now. If it isn't among them any more, nothing is held. */
export function hold(groups: readonly Group[], held: Held | null, rows: readonly IssueRow[]): readonly Group[] {
  const row = held && rows.find(({ id }) => id === held.id)
  if (!row) return groups
  const others = groups
    .map((group) => ({ ...group, rows: group.rows.filter(({ id }) => id !== held.id) }))
    .filter(({ id, rows: its }, i) => its.length > 0 || id === held.group.id || groups[i]?.rows.length === 0)
  if (!others.some(({ id }) => id === held.group.id)) {
    const after = held.after.find((id) => others.some((one) => one.id === id))
    const below = after === undefined ? held.below.find((id) => others.some((one) => one.id === id)) : undefined
    const at = after !== undefined ? others.findIndex(({ id }) => id === after) + 1
      : below !== undefined ? others.findIndex(({ id }) => id === below)
      : Math.min(held.after.length, others.length)
    others.splice(at, 0, { ...held.group, rows: [] })
  }
  return others.map((group) => {
    if (group.id !== held.group.id) return group
    const above = held.above.find((id) => group.rows.some((one) => one.id === id))
    const at = above === undefined ? 0 : group.rows.findIndex(({ id }) => id === above) + 1
    return { ...group, rows: group.rows.toSpliced(at, 0, row) }
  })
}

export interface At {
  /** The ID of an issue. */
  row: string
  column: string
}
export type Way = 'down' | 'up' | 'right' | 'left'

/** Where Enter and Tab lead from a cell. Down and up it is the same column, and the heads of
    groups are passed by. To the side it goes on in the next row. At the very end, or at the
    beginning, it stays. */
export function cellNextTo(at: At, way: Way, rows: readonly string[], columns: readonly string[]): At {
  const [y, x] = [rows.indexOf(at.row), columns.indexOf(at.column)]
  if (y < 0 || x < 0) return at
  const step = way === 'down' || way === 'right' ? 1 : -1
  if (way === 'down' || way === 'up') return { row: rows[y + step] ?? at.row, column: at.column }
  const beside = columns[x + step]
  if (beside !== undefined) return { row: at.row, column: beside }
  const [row, column] = [rows[y + step], columns.at(step === 1 ? 0 : -1)]
  return row === undefined || column === undefined ? at : { row, column }
}

/** All that is there together. Nothing if no issue has a number: that isn't 0. */
export function sumOf(rows: readonly IssueRow[], of: (row: IssueRow) => number | null): number | null {
  const all = rows.map(of).filter((one) => one !== null)
  // 0.1 and 0.2 are 0.3.
  return all.length === 0 ? null : Number(all.reduce((sum, one) => sum + one, 0).toPrecision(12))
}

/** "Hours saved" inside a sentence: "hours saved". "GPU hours" stays. */
export function inSentence(name: string): string {
  const [first = '', second = ''] = name
  return second === second.toUpperCase() && second !== second.toLowerCase() ? name : first.toLowerCase() + name.slice(first.length)
}
