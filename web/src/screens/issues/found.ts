import { useMemo } from 'react'
import { anId } from '../../parts/pieces.ts'
import { useBasics, useRows, useStore } from '../../store/hooks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { useOlder } from '../history/titles.ts'
import { finishes } from './flags.ts'
import { search } from './search.ts'

/** So many lines are drawn. Whoever looks for another one types more of it. */
const MOST = 30

export interface IssuesFound {
  /** `null` while the server is asked for a number that the window doesn't know. */
  found: readonly IssueRow[] | null
  /** What to say if there are none. */
  nothing: string
  /** That there are more than are shown, and what to do. */
  foot: string | undefined
}

const anywhere = () => 0

/** One issue, wherever somebody picks one to go on with. By its words among the open ones and what was
    finished lately, which is what the window has. By its number any issue: the server is asked for those.
    `near`: the lower its number, the further up an issue stands. Of two alike the open one comes first.
    Keep the function from one drawing to the next, or everything is put in order each time. */
export function useIssuesFound(typed: string, near: (row: IssueRow) => number = anywhere): IssuesFound {
  const { teams } = useBasics()
  const rows = useRows()
  const store = useStore()
  const words = typed.trim().replace(/^#(?=\d)/, '')
  const ids = useMemo(() => anId.test(words) ? [words.toUpperCase()] : /^[1-9]\d{0,15}$/.test(words) ? teams.map(({ prefix }) => `${prefix}-${words}`) : [], [words, teams])
  const older = useOlder(ids)
  // An issue that was moved to another team answers to its old number, too.
  const answers = [...ids.flatMap((id) => store.row(id) ?? []), ...older.pages.flatMap((page) => page.rows)]
  const named = answers.filter(({ id }, at) => answers.findIndex((one) => one.id === id) === at)
  const hits = useMemo(() => {
    const placeOf = (row: IssueRow) => 2 * near(row) + (finishes(row.status_kind) ? 1 : 0)
    return [...search(rows, words)].sort((one, other) => placeOf(one) - placeOf(other))
  }, [rows, words, near])
  const all = named.length === 0 ? hits : [...named, ...hits.filter(({ id }) => !named.some((one) => one.id === id))]
  const isAsking = all.length === 0 && older.isLoading
  return {
    found: isAsking ? null : all.slice(0, MOST),
    nothing: isAsking ? 'Searching…' : older.problem ?? (ids.length > 0 ? 'There’s no issue with this number.' : 'No open or recently finished issues match. To find an older one, type its number.'),
    foot: all.length > MOST ? `${String(all.length - MOST)} more match. Keep typing to narrow the list.` : undefined,
  }
}
