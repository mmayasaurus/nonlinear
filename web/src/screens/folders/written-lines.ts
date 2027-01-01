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

/** The start of the saved line in the textarea, which counts CRLF as one character. */
export function draftOffset(saved: string, at: number, draft: string): number {
  if (saved === draft) return Math.min(at, draft.length)
  const before = saved.replace(/\r?\n$/, '').split(/\r?\n/)
  const after = draft.replace(/\n$/, '').split('\n')
  const line = Math.min(before.length - 1, saved.slice(0, at).split('\n').length - 1)
  let target = line
  for (const { a0, a1, b0, b1 } of changedLines(before, after)) {
    if (line < a0) break
    if (line < a1) {
      // Use the corresponding replacement, or the nearer surviving neighbour.
      if (b0 < b1) target = Math.min(b0 + line - a0, b1 - 1)
      else target = b0 > 0 && (b0 === after.length || line - a0 + 1 < a1 - line) ? b0 - 1 : b0
      break
    }
    target = line + b1 - a1
  }
  return after.slice(0, target).reduce((offset, text) => offset + text.length + 1, 0)
}
