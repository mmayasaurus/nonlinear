import type { CellAt, CellChange, RowAt } from './made-of.ts'

// Which row is which. A row of a file has no name and no number of its own: as soon as another
// program puts one in above, all below have other numbers. So a change names its row by what stands
// in it, and here that is looked up in the table as it is now.

export type Rows = readonly (readonly string[])[]

interface Known {
  /** What each row is known by, from top to bottom. */
  keys: readonly string[]
  /** The numbers of the rows that have the same in them. */
  places: ReadonlyMap<string, readonly number[]>
}

const keyOf = (cells: readonly string[]) => JSON.stringify(cells)
/** Names one cell of a row as a change sees it, also while the row isn't in the table. */
export const cellKey = ({ row: { cells, nth, of }, column }: Pick<CellChange, 'row' | 'column'>) =>
  `${String(nth)}/${String(of)}:${String(column)}:${keyOf(cells)}`
/** A table is read once: it can have many thousand rows, and is asked with each letter. */
const known = new WeakMap<Rows, Known>()
function knownIn(rows: Rows): Known {
  const before = known.get(rows)
  if (before) return before
  const keys = rows.map(keyOf)
  const places = new Map<string, number[]>()
  for (const [i, key] of keys.entries()) {
    const its = places.get(key)
    if (its) its.push(i)
    else places.set(key, [i])
  }
  const now = { keys, places }
  known.set(rows, now)
  return now
}

/** This row, as a change names it. */
export function rowAt(rows: Rows, row: number): RowAt {
  const { keys, places } = knownIn(rows)
  const its = places.get(keys[row] ?? '') ?? []
  return { cells: rows[row] ?? [], nth: its.indexOf(row), of: its.length }
}

/** The number that a row has now. `null`: it is gone, or was changed, or there are more or fewer rows
    like it than there were. Then nobody can say which one was meant. */
export function placeOf(rows: Rows, { cells, nth, of }: RowAt): number | null {
  const its = knownIn(rows).places.get(keyOf(cells)) ?? []
  return its.length === of ? (its[nth] ?? null) : null
}

/** What is changed, by the number that its row has now. The last change of a cell counts. `lost`: the
    changes whose row isn't there any more, or that only wait above the table to be copied. */
export function placed(rows: Rows, changes: readonly CellChange[]): { cells: ReadonlyMap<string, CellAt>; lost: readonly CellChange[] } {
  const cells = new Map<string, CellAt>()
  const lost: CellChange[] = []
  for (const change of changes) {
    const row = change.onlyCopy ? null : placeOf(rows, change.row)
    if (row === null) lost.push(change)
    else cells.set(`${String(row)}:${String(change.column)}`, { row, column: change.column, to: change.to })
  }
  return { cells, lost }
}

/** The cells that the file doesn't have as they are here. Somebody who writes a thing and then the old
    one again has changed nothing. */
export const unsaved = (rows: Rows, changes: readonly CellChange[]): CellAt[] =>
  [...placed(rows, changes).cells.values()].filter(({ row, column, to }) => (rows[row]?.[column] ?? '') !== to)

/** Puts thrown-away changes back without letting any of them win over newer words in the same cell.
    One whose cell already has a change comes back as lost words above the table, to be copied. */
export function bringBackChanges(changes: readonly CellChange[], back: readonly CellChange[], rows: Rows | undefined): CellChange[] {
  const cellOf = (one: CellChange) => {
    if (one.onlyCopy) return null
    const row = rows ? placeOf(rows, one.row) : null
    return row === null ? cellKey(one) : `at:${String(row)}:${String(one.column)}`
  }
  const taken = new Set(changes.flatMap((one) => {
    const cell = cellOf(one)
    return cell === null ? [] : [cell]
  }))
  const next = [...changes]
  let top = [...next, ...back].reduce((most, { id }) => Math.max(most, id), 0)
  const used = new Set(next.map(({ id }) => id))
  for (const one of back) {
    const cell = cellOf(one)
    const isTaken = cell !== null && taken.has(cell)
    const id = used.has(one.id) ? ++top : one.id
    used.add(id)
    next.push(isTaken ? { ...one, id, onlyCopy: true } : { ...one, id })
  }
  return next
}

/** For whoever keeps the changes: what is left of them once some are saved. `sent`: those that were
    there when it was saved. `was`: the table as it stood then. A row that was saved keeps being that
    row by where it stood in `was` and what `sent` put into it: if another program changed the table
    meanwhile so that two rows are alike and it can't be known, `placeOf` finds none and the change
    waits above the table. */
export function afterSaving(changes: readonly CellChange[], sent: readonly CellChange[], was: Rows): CellChange[] {
  const saved = new Map(sent.map(({ id, to }) => [id, to]))
  // One that was written on since stays, with what it says now.
  const left = changes.filter(({ id, to }) => saved.get(id) !== to)
  if (left.length === 0) return []
  const changed = new Map<number, string[]>()
  for (const one of sent) {
    if (one.onlyCopy) continue
    const at = placeOf(was, one.row)
    if (at === null) continue
    const cells = changed.get(at) ?? [...(was[at] ?? [])]
    while (cells.length <= one.column) cells.push('')
    cells[one.column] = one.to
    changed.set(at, cells)
  }
  const expected = was.map((row, i) => changed.get(i) ?? row)
  return left.map((change) => {
    if (change.onlyCopy) return change
    const before = placeOf(was, change.row)
    return before === null ? change : { ...change, row: rowAt(expected, before) }
  })
}

/** Which line of the table on the screen a row is, for as long as the table is shown. */
export interface Lines {
  rows: Rows
  ids: readonly number[]
  next: number
}

/** What somebody here has written into the table as it was: the number of the row, then of the column.
    `null`: they are writing in it, so anything may stand there now. */
export type Written = ReadonlyMap<number, ReadonlyMap<number, string | null>>

/** `changes`: those of this table. `own`: the cell that somebody is writing in. */
export function writtenIn(rows: Rows, changes: readonly CellChange[], own: { row: number; column: number } | null): Written {
  const written = new Map<number, Map<number, string | null>>()
  const put = (row: number, column: number, to: string | null) => {
    const its = written.get(row)
    if (its) its.set(column, to)
    else written.set(row, new Map([[column, to]]))
  }
  for (const { row, column, to } of placed(rows, changes).cells.values()) put(row, column, to)
  if (own && own.row >= 0) put(own.row, own.column, null)
  return written
}

/** The rows that stand where they stood, if there are as many as before: those that say the same, and
    those in which only that is another word now that somebody here wrote. Two rows can be alike once
    one was saved, so what is in them doesn't say which one is which. */
function stayed(rows: Rows, before: Rows, written: Written): (number | null)[] {
  const from: (number | null)[] = rows.map(() => null)
  if (rows.length !== before.length) return from
  const [now, old] = [knownIn(rows).keys, knownIn(before).keys]
  /** Whether all is as it was but for what was written here. `isAny`: and that may be anything now,
      as for somebody who wrote on after the save had begun. */
  const isSaved = (i: number, isAny: boolean) => {
    const its = written.get(i)
    const [one, other] = [rows[i] ?? [], before[i] ?? []]
    return its !== undefined && Array.from({ length: Math.max(one.length, other.length) }, (_, column) => column).every((column) => {
      const cell = one[column] ?? ''
      const to = its.get(column)
      return cell === (other[column] ?? '') || to === null || cell === to || (isAny && to !== undefined)
    })
  }
  const left = new Set<string>()
  for (const [i, key] of now.entries()) {
    if (key === old[i] || isSaved(i, false)) from[i] = i
    else left.add(key)
  }
  // A row that stands somewhere else as it was is no row that was written in here.
  for (const i of written.keys()) if (i < rows.length && from[i] === null && !left.has(old[i] ?? '') && isSaved(i, true)) from[i] = i
  return from
}

/** The lines of a table once it has changed. A row that is still there keeps its line, wherever it
    stands now. So does one that was changed where it stood. Whatever has the focus in it stays. */
export function linesOf(rows: Rows, before?: Lines, written: Written = new Map()): Lines {
  if (!before) return { rows, ids: rows.map((_, i) => i), next: rows.length }
  const { keys } = knownIn(rows)
  const { places } = knownIn(before.rows)
  const stands = stayed(rows, before.rows, written)
  const used = new Set(stands)
  const taken = new Map<string, number>()
  const from = keys.map((key, i) => {
    const same = stands[i] ?? null
    if (same !== null) return same
    const its = places.get(key) ?? []
    let nth = taken.get(key) ?? 0
    while (nth < its.length && used.has(its[nth] ?? null)) nth++
    taken.set(key, nth + 1)
    const old = its[nth] ?? null
    used.add(old)
    return old
  })
  let { next } = before
  let last = -1
  const ids = from.map((old) => {
    // Right behind the row above it something is missing: that was this one.
    const its = old ?? (last + 1 < before.rows.length && !used.has(last + 1) ? last + 1 : null)
    if (its === null) return next++
    used.add(its)
    last = its
    return before.ids[its] ?? next++
  })
  return { rows, ids, next }
}

/** By what they say, and not as objects: a store may read its draft anew for each picture. */
export const isSame = (one: CellChange, other: CellChange | undefined) =>
  one.id === other?.id && one.column === other.column && one.to === other.to && one.onlyCopy === other.onlyCopy && one.row.nth === other.row.nth && one.row.of === other.row.of && one.row.cells.length === other.row.cells.length && one.row.cells.every((cell, i) => cell === other.row.cells[i])
