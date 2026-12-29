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

const keyOf = (cells: readonly string[]) => cells.join('\u0000')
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
  const taken = rows ? new Set(placed(rows, changes).cells.keys()) : undefined
  const next = [...changes]
  let top = next.reduce((most, { id }) => Math.max(most, id), 0)
  const used = new Set(next.map(({ id }) => id))
  for (const one of back) {
    const row = rows && !one.onlyCopy ? placeOf(rows, one.row) : null
    const cell = row === null ? null : `${String(row)}:${String(one.column)}`
    const isTaken = cell !== null && taken?.has(cell) === true
    const id = used.has(one.id) ? ++top : one.id
    used.add(id)
    next.push(isTaken ? { ...one, id, onlyCopy: true } : { ...one, id })
    if (cell !== null && !isTaken) taken?.add(cell)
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

/** The lines of a table once it has changed. A row that is still there keeps its line, wherever it
    stands now. So does one that was changed where it stood. Whatever has the focus in it stays. */
export function linesOf(rows: Rows, before?: Lines): Lines {
  if (!before) return { rows, ids: rows.map((_, i) => i), next: rows.length }
  const { keys } = knownIn(rows)
  const { places } = knownIn(before.rows)
  const taken = new Map<string, number>()
  const from = keys.map((key) => {
    const nth = taken.get(key) ?? 0
    taken.set(key, nth + 1)
    return places.get(key)?.[nth] ?? null
  })
  const used = new Set(from)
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
