import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useStore } from '../../store/hooks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { RowsPage } from '../../wire/RowsPage.ts'

/** The server gives so many at once. */
const PAGE = 1_000

const asks = (before: number | null) => ({ window: { rows: { finished: { before, limit: PAGE } } } }) as const

/** The rows of a place, with everything that was finished longer than 14 days ago, if the view
    shows that. The window has only the others by itself. They come a thousand at a time, the last
    finished first, and each thousand is asked for again when one of its issues changes. */
export function useWithFinished(rows: readonly IssueRow[], isWanted: boolean, isHere: (row: IssueRow) => boolean): readonly IssueRow[] {
  const store = useStore()
  /** Where each page begins. */
  const [begins, setBegins] = useState<readonly (number | null)[]>([null])
  const last = useRef<readonly (RowsPage | undefined)[]>([])
  const pages = useSyncExternalStore(
    store.subscribe,
    useCallback(() => {
      const now = isWanted ? begins.map((before) => store.answered(asks(before)).answer as RowsPage | undefined) : []
      if (now.length !== last.current.length || now.some((page, i) => page !== last.current[i])) last.current = now
      return last.current
    }, [store, begins, isWanted]),
  )
  useEffect(() => {
    if (!isWanted) return
    const ends = begins.map((before, i) => store.watch(asks(before), { issues: pages[i]?.rows.map(({ id }) => id) ?? [] }))
    return () => {
      for (const end of ends) end()
    }
  }, [store, begins, pages, isWanted])
  // As long as a page is full, there can be one more.
  const oldest = pages.at(-1)
  const next = oldest && oldest.rows.length >= PAGE ? Math.min(...oldest.rows.map(({ finished_at }) => finished_at ?? Infinity)) : undefined
  if (next !== undefined && Number.isFinite(next) && begins.at(-1) !== next) setBegins([...begins, next])
  return useMemo(() => {
    if (pages.length === 0) return rows
    const known = new Set(rows.map(({ id }) => id))
    const older = new Map(pages.flatMap((page) => page?.rows ?? []).filter((row) => !known.has(row.id) && isHere(row)).map((row) => [row.id, row]))
    return older.size === 0 ? rows : [...rows, ...older.values()]
  }, [rows, pages, isHere])
}
