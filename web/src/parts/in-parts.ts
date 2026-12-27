import { slowIn, type Slow } from './long-words.tsx'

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
  // Shorter by half, until it is little enough. A hundred letters always are, and of those that
  // cost next to nothing there may be `characters`.
  while (end - from > 100 && costOf(slowIn(text.slice(from, end))) > milliseconds) end = from + Math.floor((end - from) / 2)
  if (end === text.length) return end
  const line = text.lastIndexOf('\n', end - 1) + 1
  if (line > (from + end) / 2) return line
  // Most emoji are two signs, and half of one is nothing.
  return /[\udc00-\udfff]/.test(text.charAt(end)) ? end + 1 : end
}

/** About how long the browser takes to lay out what isn't cheap, in milliseconds. Measured in
    WebKit, in a narrow column. */
export function costOf({ costly, accents, changes }: Omit<Slow, 'letters'>): number {
  return costly * 0.0015 + accents * 0.01 + changes * 0.025
}
