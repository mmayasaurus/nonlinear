import type { HistoryLine } from '../../wire/HistoryLine.ts'
import { hasValues, knownInWords } from '../history/past.ts'
import type { LastChange } from './commands.tsx'

/** The last thing that the owner changed and that can still be taken back. `others`: how many
    other issues go back with it. Of what one call did, the first line stands for all. */
export function lastChangeIn(lines: readonly HistoryLine[]): (LastChange & { others: number }) | null {
  // What was taken back, and the taking back itself, are over: else the menu would only ever
  // offer to go back and forth.
  const line = lines.find(({ can_undo, undone, by, undoes }) => can_undo && !undone && undoes == null && by === 'owner')
  if (!line) return null
  const did = knownInWords(line)?.replace(/^You /, 'you ') ?? 'you changed something'
  const words = line.issue === null ? did.charAt(0).toUpperCase() + did.slice(1) : `${line.issue}, ${did}`
  return {
    event: line.event,
    words: line.together > 0 ? `${words}, and ${line.together === 1 ? 'another issue' : `${String(line.together)} other issues`}` : words,
    ...(hasValues(line) && { values: [line.before ?? 'nothing', line.after ?? 'nothing'] as const }),
    others: line.together,
  }
}
