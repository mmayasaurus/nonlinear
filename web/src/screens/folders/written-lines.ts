import { diffArrays } from 'diff'
import { hunksOf, type Hunk } from '../../parts/page/hunks.ts'

/** So long it may take to find what differs, in milliseconds. After that the whole part that
    differs counts as written. */
const TIMEOUT = 50

/** The lines of a text that aren't in the file like that, as stretches: from the first one, and up
    to the one after the last. A line is counted from 0. */
export function writtenLines(file: string, now: string): { from: number; to: number }[] {
  if (file === now) return []
  return changedLines(file.split('\n'), now.split('\n')).flatMap(({ b0, b1 }) => b0 === b1 ? [] : [{ from: b0, to: b1 }])
}

/** Both sides of each change, in lines, for a comparison or the marks in a file. */
export function changedLines(was: string[], is: string[]): Hunk[] {
  // Whoever writes somewhere in a long file changes a few lines of it. All that is the same before
  // and after them needn't be compared.
  let start = 0
  while (start < was.length && start < is.length && was[start] === is[start]) start++
  let end = 0
  while (end < was.length - start && end < is.length - start && was[was.length - 1 - end] === is[is.length - 1 - end]) end++
  const [oldPart, newPart] = [was.slice(start, was.length - end), is.slice(start, is.length - end)]
  const changes = diffArrays(oldPart, newPart, { timeout: TIMEOUT })
  return changes ? hunksOf(changes, start, start) : [{ a0: start, a1: was.length - end, b0: start, b1: is.length - end }]
}
