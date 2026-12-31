import { diffArrays } from 'diff'

// Two texts line by line, as the Code tab shows them.

/** One line. It has a number on each side where it stands. */
export interface Line {
  before?: number
  after?: number
  text: string
}

/** What stands side by side. Below one another, `left` has every line. */
export interface Row {
  /** Stays the same while the file changes around it. */
  id: string
  left?: Line
  right?: Line
  isSame: boolean
}

/** Lines that are the same on both sides and are folded away. */
export interface Fold {
  id: string
  folded: readonly Row[]
}

export interface Compared {
  rows: readonly Row[]
  added: number
  removed: number
  /** It took too long to find out which lines belong together, so every line counts as changed. */
  isGuess: boolean
}

/** So long it may take to compare, in milliseconds. */
const TIMEOUT = 200
/** So many lines stand around a change. */
const AROUND = 3
/** Fewer than this are never folded: the fold would save nothing. */
const FEWEST = 4

export const linesOf = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? []

/** The lines of the file as it is now, each with a name that it keeps when others come or go around
    it. So whoever reads keeps their place, and what they have selected. */
export interface Named {
  text: string
  lines: readonly string[]
  names: readonly number[]
  next: number
}

export function named(text: string, before?: Named): Named {
  const lines = linesOf(text)
  let next = before?.next ?? 0
  const changes = before && diffArrays([...before.lines], lines, { timeout: TIMEOUT })
  if (!before || !changes) return { text, lines, names: lines.map(() => next++), next }
  const names: number[] = []
  let old = 0
  for (const { added, removed, value } of changes) {
    for (let i = 0; i < value.length; i++) {
      if (added) names.push(next++)
      else if (removed) old++
      else names.push(before.names[old++] ?? next++)
    }
  }
  return { text, lines, names, next }
}

export function compare(before: string, now: Named, beside: boolean): Compared {
  const were = linesOf(before)
  const found = diffArrays(were, [...now.lines], { timeout: TIMEOUT })
  const changes = found ?? [
    { added: false, removed: true, value: were },
    { added: true, removed: false, value: [...now.lines] },
  ]
  const rows: Row[] = []
  let [old, next, waiting, same] = [0, 0, 0, 0]
  for (const { added, removed, value } of changes) {
    if (!added) waiting = 0
    for (const text of value) {
      if (removed) {
        rows.push({ id: `before-${String(++old)}`, left: { before: old, text }, isSame: false })
        waiting++
        continue
      }
      const id = `now-${String(now.names[next])}`
      next++
      if (!added) {
        same++
        const line = { before: ++old, after: next, text }
        rows.push({ id, left: line, ...(beside && { right: line }), isSame: true })
        continue
      }
      const line = { after: next, text }
      const across = beside && waiting > 0 ? rows[rows.length - waiting] : undefined
      if (across) {
        rows[rows.length - waiting] = { ...across, id, right: line }
        waiting--
      } else {
        rows.push({ id, ...(beside ? { right: line } : { left: line }), isSame: false })
      }
    }
  }
  return { rows, added: next - same, removed: old - same, isGuess: !found }
}

/** Folds what is the same, except around each change and what somebody opened. */
export function folded(rows: readonly Row[], opened: ReadonlySet<string>): (Row | Fold)[] {
  const near = new Uint8Array(rows.length)
  rows.forEach(({ isSame }, at) => {
    if (!isSame) near.fill(1, Math.max(0, at - AROUND), at + AROUND + 1)
  })
  const shown: (Row | Fold)[] = []
  let run: Row[] = []
  const end = () => {
    const [first] = run
    if (first && run.length >= FEWEST) shown.push({ id: `fold-${first.id}`, folded: run })
    else shown.push(...run)
    run = []
  }
  rows.forEach((row, at) => {
    if (near[at] === 0 && !opened.has(row.id)) {
      run.push(row)
      return
    }
    end()
    shown.push(row)
  })
  end()
  return shown
}
