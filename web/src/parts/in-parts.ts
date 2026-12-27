import { slowIn } from './long-words.tsx'

/** How much of a text is shown at once. */
export interface Much {
  characters: number
  /** About how long the browser may take to lay it out. */
  milliseconds: number
}

/** Where the next part of a text ends that is too long to be shown at once. No more than it may
    be, and at the end of a line if there is one near. */
export function endOfPart(text: string, from: number, { characters, milliseconds }: Much): number {
  let end = Math.min(from + characters, text.length)
  // Shorter by half, until it is little enough. A hundred letters always are.
  while (end - from > 100 && costOf(text.slice(from, end)) > milliseconds) end = from + Math.floor((end - from) / 2)
  if (end === text.length) return end
  const line = text.lastIndexOf('\n', end - 1) + 1
  if (line > (from + end) / 2) return line
  // Most emoji are two signs, and half of one is nothing.
  return /[\udc00-\udfff]/.test(text.charAt(end)) ? end + 1 : end
}

/** In milliseconds, for what isn't cheap. The numbers are those of `layout` in markdown.tsx. */
function costOf(part: string): number {
  const { costly, accents, changes } = slowIn(part)
  return costly * 0.0015 + accents * 0.01 + changes * 0.025
}
