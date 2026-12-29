import { plain } from '../../parts/plain.ts'
import type { Emoji } from './made-of.ts'

/** Six that are one press away. */
export const near: readonly Pick<Emoji, 'emoji' | 'name'>[] = [
  { emoji: '👍', name: 'Thumbs up' },
  { emoji: '❤️', name: 'Red heart' },
  { emoji: '🎉', name: 'Party popper' },
  { emoji: '😄', name: 'Smiling face' },
  { emoji: '👀', name: 'Eyes' },
  { emoji: '🙏', name: 'Folded hands' },
]

/** So many are shown at once. Whoever looks for one types on. */
export const MOST = 60

/** Those whose name, or another word for them, begins with each word that was typed. */
export function byName(all: readonly Emoji[], typed: string): Emoji[] {
  const asked = plain(typed).split(/\s+/).filter(Boolean)
  if (asked.length === 0) return []
  const fits = (words: string) => {
    const its = plain(words).split(/[\s-]+/)
    return asked.every((word) => its.some((one) => one.startsWith(word)))
  }
  const found = all.filter(({ name, words }) => fits([name, ...words].join(' ')))
  const [first, others] = [found.filter(({ name }) => fits(name)), found.filter(({ name }) => !fits(name))]
  return [...first, ...others].slice(0, MOST)
}
