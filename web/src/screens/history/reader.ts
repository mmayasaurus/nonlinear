import { inParts, type ReadInParts } from '../../store/in-parts.ts'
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
  return (issue: string | null, by: HistoryBy, count: number, data: number): Read =>
    read(JSON.stringify([issue, by, data]), (before, limit) => ({ window: { history: { issue, before, limit, by } } }), count)
}
