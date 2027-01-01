import type { Answered } from './store.ts'

/** Of one part. The server gives 1,000 lines at most, and one more is always asked for: only so
    it is known whether there are earlier ones. */
export const MOST = 900

/** After going back to a backup the same number can mean another change or issue. */
export function answerIn<T>(read: Answered<T>, data: number): T | undefined {
  return read.data === data ? read.answer : undefined
}

export interface ReadInParts<P, A, L> {
  /** What has to be asked, in this order: each part begins where the one before ended. */
  parts: readonly P[]
  /** What came to each of them. */
  answers: readonly A[]
  lines: readonly L[]
  hasMore: boolean
  /** Something of it is still on its way. */
  isLoading: boolean
  /** The moment that all of it is at least of, as `Answered` has it. */
  at: number | undefined
  problem: string | undefined
}

/** Puts the newest lines of a long list together out of what the store has. It is all asked from
    the top each time, so a line that changed says so, wherever it stands. While more is on its
    way, the lines that were there stay. As long as nothing is new it gives the same object. `of`
    says which list it is: the lines of another one never stay. */
export function inParts<P, A, L, Cursor = number>(answered: (part: P) => Answered<A>, linesOf: (answer: A) => readonly L[], numberOf: (line: L, count: number) => Cursor, size = MOST) {
  let last: { of: string; data: number; used: readonly unknown[]; read: ReadInParts<P, A, L> } | undefined
  return (of: string, data: number, partOf: (before: Cursor | null, limit: number) => P, count: number): ReadInParts<P, A, L> => {
    const parts: P[] = []
    const answers: A[] = []
    const lines: L[] = []
    const used: unknown[] = [count]
    const moments: (number | undefined)[] = []
    let [hasMore, isWhole, problem] = [true, true, undefined as string | undefined]
    for (let left = count; left > 0 && hasMore; left -= size) {
      const some = Math.min(left, size)
      const end = lines.at(-1)
      const part = partOf(end === undefined ? null : numberOf(end, lines.length), some + 1)
      parts.push(part)
      const said = answered(part)
      used.push(said)
      problem ??= said.problem
      const answer = answerIn(said, data)
      if (answer === undefined) {
        isWhole = false
        break
      }
      moments.push(said.at)
      answers.push(answer)
      const its = linesOf(answer)
      lines.push(...its.slice(0, some))
      hasMore = its.length > some
    }
    const before = last?.of === of && last.data === data ? last : undefined
    if (before && before.used.length === used.length && before.used.every((one, i) => one === used[i])) return before.read
    const at = moments.includes(undefined) ? undefined : Math.min(...(moments as number[]))
    const read: ReadInParts<P, A, L> = isWhole
      ? { parts, answers, lines, hasMore, isLoading: false, at, problem }
      : { parts, answers: before?.read.answers ?? answers, lines: before?.read.lines ?? lines, hasMore: before?.read.hasMore ?? false, isLoading: problem === undefined, at: before?.read.at, problem }
    last = { of, data, used, read }
    return read
  }
}
