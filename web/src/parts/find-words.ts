import { plain } from './plain.ts'

/** Normalizes text for a search: lowercase without accents, `-` and `/` as spaces, and
    British "colour" matched as "color". */
export function normalize(text: string): string {
  return plain(text)
    .replace(/[-/]+/g, ' ')
    .replace(/colour/g, 'color')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Whether every typed word appears somewhere in `text`, in any order. */
export function matches(text: string, words: readonly string[]): boolean {
  const all = normalize(text)
  return words.every((word) => all.includes(word))
}
