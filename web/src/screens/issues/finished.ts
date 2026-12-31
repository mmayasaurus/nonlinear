import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { RowsPage } from '../../wire/RowsPage.ts'

/** The server gives so many at once. */
const PAGE = 1_000

const asks = (before: number | null, limit: number) => ({ window: { rows: { finished: { before, limit } } } }) as const

/** What was finished, as far as it is here. */
export interface Finished {
  problem?: string | undefined
  /** Where each page begins: it has what was finished before that. The last one can still be on
      its way. */
  begins: readonly (number | null)[]
  pages: readonly RowsPage[]
  rows: readonly IssueRow[]
}
export const nothingYet: Finished = { begins: [], pages: [], rows: [] }

/** The pages that the store has now. Where the next one begins is always asked of the one before
    it: what was just finished pushes the others down, and what is opened again lets them come up.
    So a page that is as it was leaves all behind it as they are. `was`: what this gave the last
    time, and it gives the same again if nothing is new. */
export function finishedNow(store: Pick<Store, 'answered'>, was: Finished, limit = PAGE): Finished {
  let problem: string | undefined
  const begins: (number | null)[] = []
  const pages: RowsPage[] = []
  const rows = new Map<string, IssueRow>()
  for (let before: number | null | undefined = null; before !== undefined; ) {
    begins.push(before)
    const answer = store.answered(asks(before, limit))
    problem ??= answer.problem
    const page = answer.answer as RowsPage | undefined
    if (!page) {
      // Until the rest is here again, what was there before stays, or the list would jump.
      for (const row of was.rows) if (!rows.has(row.id) && (before === null || (row.finished_at ?? 0) < before)) rows.set(row.id, row)
      break
    }
    pages.push(page)
    for (const row of page.rows) rows.set(row.id, row)
    // As long as a page is full, there can be one more.
    const first = page.rows.reduce((time, { finished_at }) => Math.min(time, finished_at ?? time), Infinity)
    before = page.rows.length >= limit && Number.isFinite(first) ? first : undefined
  }
  const isSame = <T,>(some: readonly T[], others: readonly T[]) => some.length === others.length && some.every((one, i) => one === others[i])
  return problem === was.problem && isSame(begins, was.begins) && isSame(pages, was.pages) ? was : { problem, begins, pages, rows: [...rows.values()] }
}

/** Each page is asked for again when one of its issues changes, and when one comes that belongs
    into it: out of the trash, for example. Gives back what ends that. */
export function follow(store: Pick<Store, 'watch'>, { begins, pages }: Finished, limit = PAGE): () => void {
  const ends = begins.map((before, i) =>
    store.watch(asks(before, limit), { issues: pages[i]?.rows.map(({ id }) => id) ?? [], finished: { since: begins[i + 1] ?? null, before } }),
  )
  // Only once whoever ends this has watched the next ones: the store forgets most of what nobody
  // watches, and would ask for all of those pages anew, again and again.
  return () => {
    queueMicrotask(() => {
      for (const end of ends) end()
    })
  }
}

/** A sample of the whole copy must wait until the last page has arrived. */
export function useFinished(isWanted: boolean): Finished {
  const store = useStore()
  const last = useRef(nothingYet)
  const finished = useSyncExternalStore(
    store.subscribe,
    useCallback(() => (last.current = isWanted ? finishedNow(store, last.current) : nothingYet), [store, isWanted]),
  )
  useEffect(() => follow(store, finished), [store, finished])
  return finished
}

/** The rows of a place, with everything that was finished longer than 14 days ago, if the view
    shows that. The window has only the others by itself. They come a thousand at a time, the last
    finished first. */
export function useWithFinished(rows: readonly IssueRow[], isWanted: boolean, isHere: (row: IssueRow) => boolean): readonly IssueRow[] {
  const finished = useFinished(isWanted)
  return useMemo(() => withFinished(rows, finished, isHere), [rows, finished, isHere])
}

export function withFinished(rows: readonly IssueRow[], finished: Finished, isHere: (row: IssueRow) => boolean) {
  if (finished.rows.length === 0) return rows
  const known = new Set(rows.map(({ id }) => id))
  const older = finished.rows.filter((row) => !known.has(row.id) && isHere(row))
  return older.length === 0 ? rows : [...rows, ...older]
}
