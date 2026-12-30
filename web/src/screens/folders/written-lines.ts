import { diffArrays } from 'diff'

/** So long it may take to find what differs, in milliseconds. After that the whole part that
    differs counts as written. */
const TIMEOUT = 50

/** The lines of a text that aren't in the file like that, as stretches: from the first one, and up
    to the one after the last. A line is counted from 0. */
export function writtenLines(file: string, now: string): { from: number; to: number }[] {
  if (file === now) return []
  const [was, is] = [file.split('\n'), now.split('\n')]
  // Whoever writes somewhere in a long file changes a few lines of it. All that is the same before
  // and after them needn't be compared.
  let start = 0
  while (start < was.length && start < is.length && was[start] === is[start]) start++
  let end = 0
  while (end < was.length - start && end < is.length - start && was[was.length - 1 - end] === is[is.length - 1 - end]) end++
  const [oldPart, newPart] = [was.slice(start, was.length - end), is.slice(start, is.length - end)]
  const changes = diffArrays(oldPart, newPart, { timeout: TIMEOUT })
  if (!changes) return newPart.length === 0 ? [] : [{ from: start, to: start + newPart.length }]
  const found: { from: number; to: number }[] = []
  let at = start
  for (const { added, removed, value } of changes) {
    if (added) found.push({ from: at, to: at + value.length })
    if (!removed) at += value.length
  }
  return found
}
