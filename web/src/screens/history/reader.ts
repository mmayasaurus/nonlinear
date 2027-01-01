import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useStore } from '../../store/hooks.tsx'
import { anything } from './anything.ts'
import { answerIn, inParts, type ReadInParts } from '../../store/in-parts.ts'
import type { Answered } from '../../store/store.ts'
import type { HistoryBy } from '../../wire/HistoryBy.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'

export { MOST } from '../../store/in-parts.ts'

/** What is asked of the server for a part of the history. */
export interface Part {
  window: { history: { issue: string | null; before: number | null; limit: number; by: HistoryBy } }
}

/** So many lines more with each "Show earlier ones". */
export const STEP = 100

export type Read = Omit<ReadInParts<Part, HistoryLine[], HistoryLine>, 'answers'>

/** Puts the newest lines of a history together out of what the store has. */
export function reader(answered: (part: Part) => Answered<HistoryLine[]>) {
  const read = inParts(answered, (lines) => lines, ({ event }: HistoryLine) => event)
  return (issue: string | null, by: HistoryBy, count: number, data: number, start: number | null = null): Read =>
    read(JSON.stringify([issue, by, start]), data, (before, limit) => ({ window: { history: { issue, before: before ?? start, limit, by } } }), count)
}

export function useHistoryLines(issue: string | null, by: HistoryBy, count: number, data: number, start: number | null = null): Read {
  const store = useStore()
  const read = useMemo(() => reader((part) => store.answered(part) as ReturnType<Parameters<typeof reader>[0]>), [store])
  const now = useSyncExternalStore(store.subscribe, () => read(issue, by, count, data, start))
  const asked = JSON.stringify(now.parts)
  useEffect(() => {
    const ends = (JSON.parse(asked) as Part[]).map((part) => store.watch(part, { anyIssue: true, parts: anything }))
    return () => {
      for (const end of ends) end()
    }
  }, [store, asked])
  return now
}

/** Activity and the window's Undo both ask for a longer page while keeping the last one. */
export function useKeptHistory(read: Answered<HistoryLine[]>, limit: number, data: number) {
  const answer = answerIn(read, data)
  const [kept, setKept] = useState<{ lines: HistoryLine[]; isAll: boolean; data: number; at: number | undefined }>()
  let page = kept?.data === data ? kept : undefined
  if (answer && (answer !== page?.lines || read.at !== page.at)) {
    page = { lines: answer, isAll: answer.length < limit, data, at: read.at }
    setKept(page)
  }
  return { answer, page }
}
