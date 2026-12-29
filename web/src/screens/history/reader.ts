import type { Answered } from '../../store/store.ts'
import type { HistoryBy } from '../../wire/HistoryBy.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'

/** What is asked of the server for a part of the history. */
export interface Part {
  window: { history: { issue: string | null; before: number | null; limit: number; by: HistoryBy } }
}

/** So many lines more with each "Show earlier ones". */
export const STEP = 100
/** Of one part. The server gives 1,000 lines at most, and one more is always asked for: only so
    it is known whether there are earlier ones. */
export const MOST = 900

export interface Read {
  /** What has to be asked, in this order: each part begins where the one before ended. */
  parts: readonly Part[]
  lines: readonly HistoryLine[]
  hasMore: boolean
  /** Something of it is still on its way. */
  isLoading: boolean
  /** The moment that all of it is at least of, as `Answered` has it. */
  at: number | undefined
  problem: string | undefined
}

/** Puts the newest lines of a history together out of what the store has. It is all asked from the
    top each time, so a line that is taken back says so, wherever it stands. While more is on its
    way, the lines that were there stay. As long as nothing is new it gives the same object. */
export function reader(answered: (part: Part) => Answered<HistoryLine[]>) {
  let last: { of: string; used: readonly unknown[]; read: Read } | undefined
  return (issue: string | null, by: HistoryBy, count: number, data: number): Read => {
    const parts: Part[] = []
    const lines: HistoryLine[] = []
    const used: unknown[] = [count]
    const moments: (number | undefined)[] = []
    let [hasMore, isWhole, problem] = [true, true, undefined as string | undefined]
    for (let left = count; left > 0 && hasMore; left -= MOST) {
      const some = Math.min(left, MOST)
      const part: Part = { window: { history: { issue, before: lines.at(-1)?.event ?? null, limit: some + 1, by } } }
      parts.push(part)
      const said = answered(part)
      used.push(said)
      problem ??= said.problem
      if (said.answer === undefined) {
        isWhole = false
        break
      }
      moments.push(said.at)
      lines.push(...said.answer.slice(0, some))
      hasMore = said.answer.length > some
    }
    const of = JSON.stringify([issue, by, data])
    const before = last?.of === of ? last : undefined
    if (before && before.used.length === used.length && before.used.every((one, i) => one === used[i])) return before.read
    const at = moments.includes(undefined) ? undefined : Math.min(...(moments as number[]))
    const read: Read = isWhole
      ? { parts, lines, hasMore, isLoading: false, at, problem }
      : { parts, lines: before?.read.lines ?? lines, hasMore: before?.read.hasMore ?? false, isLoading: problem === undefined, at: before?.read.at, problem }
    last = { of, used, read }
    return read
  }
}
