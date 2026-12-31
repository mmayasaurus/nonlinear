import type { Answered } from '../../store/store.ts'
import { answerIn } from '../../store/in-parts.ts'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useStore, useWhichData } from '../../store/hooks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { RowsPage } from '../../wire/RowsPage.ts'

/** What is asked of the server for some issues. */
export interface These {
  window: { rows: { these: string[] } }
}

/** So many issues at most can be asked for in one call: `AT_ONCE` in crates/core/src/sizes.rs. */
export const AT_ONCE = 1_000

interface Rows {
  isLoading: boolean
  problem: string | undefined
  /** What has to be asked. Nothing if there is nothing to ask for. */
  parts: readonly These[]
  pages: readonly RowsPage[]
  /** By the ID of the issue. One in the trash has none. */
  rows: ReadonlyMap<string, IssueRow>
}

/** Puts what is known of issues together out of what the store has. While more of them are on their
    way, those that were there stay. As long as nothing is new it gives the same object. */
export function rowsOf(answered: (part: These) => Answered<RowsPage>) {
  let last: { data: number; of: string; used: readonly unknown[]; read: Rows } | undefined
  return (ids: readonly string[], data: number): Rows => {
    if (last?.data !== data) last = undefined
    const parts: These[] = []
    for (let at = 0; at < ids.length; at += AT_ONCE) parts.push({ window: { rows: { these: ids.slice(at, at + AT_ONCE) } } })
    const answers = parts.map(answered)
    const used = answers.map((answer) => answerIn(answer, data))
    const problem = answers.find((answer) => answer.problem)?.problem
    const of = ids.join(' ')
    if (last?.of === of && last.read.problem === problem && last.used.every((one, i) => one === used[i])) return last.read
    const rows = new Map<string, IssueRow>()
    parts.forEach(({ window: { rows: { these } } }, i) => {
      const said = used[i]
      const its = said && new Map(said.rows.map((row) => [row.id, row]))
      for (const id of these) {
        const row = its ? its.get(id) : last?.read.rows.get(id)
        if (row !== undefined) rows.set(id, row)
      }
    })
    last = { data, of, used, read: { parts, rows, pages: used.filter((page) => page !== undefined), isLoading: used.includes(undefined), problem } }
    return last.read
  }
}

/** What is known of these issues that the window doesn't have by itself, because they were
    finished long ago. They are asked for, and one in the trash has nothing. */
export function useOlderRows(issues: readonly string[]): ReadonlyMap<string, IssueRow> {
  return useOlder(issues).rows
}

export function useOlder(issues: readonly string[]): Rows {
  const store = useStore()
  return useTheseRows([...new Set(issues)].filter((id) => store.row(id) === undefined).sort())
}

/** Keep the requested order of the parts, including issues that have since moved to another team. */
export function useTheseRows(issues: readonly string[]): Rows {
  const store = useStore()
  const data = useWhichData()
  const read = useMemo(() => rowsOf((part) => store.answered(part) as Answered<RowsPage>), [store])
  const result = useSyncExternalStore(store.subscribe, () => read(issues, data))
  const asked = JSON.stringify(result.parts)
  useEffect(() => {
    const ends = (JSON.parse(asked) as These[]).map((part) => store.watch(part, { issues: part.window.rows.these }))
    return () => {
      // Give the next list time to watch the pages it keeps before the store forgets them.
      queueMicrotask(() => {
        for (const end of ends) end()
      })
    }
  }, [store, asked])
  return result
}
