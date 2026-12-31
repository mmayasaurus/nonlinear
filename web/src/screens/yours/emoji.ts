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

/** "Thumbs-up" is two words, whoever writes it. */
const wordsIn = (text: string) => plain(text).split(/[\s-]+/).filter(Boolean)

/** Those whose name, or another word for them, begins with each word that was typed. */
export function byName(all: readonly Emoji[], typed: string): Emoji[] {
  const asked = wordsIn(typed)
  if (asked.length === 0) return []
  const fits = (words: string) => {
    const its = wordsIn(words)
    return asked.every((word) => its.some((one) => one.startsWith(word)))
  }
  const found = all.filter(({ name, words }) => fits([name, ...words].join(' ')))
  const [first, others] = [found.filter(({ name }) => fits(name)), found.filter(({ name }) => !fits(name))]
  return [...first, ...others].slice(0, MOST)
}

export const emoji: readonly Emoji[] = [
  { emoji: '🐑', name: 'Ewe', words: ['sheep', 'wool', 'animal'] },
  { emoji: '🐏', name: 'Ram', words: ['sheep', 'horns', 'animal'] },
  { emoji: '🚀', name: 'Rocket', words: ['ship', 'fast', 'space'] },
  { emoji: '🧶', name: 'Yarn', words: ['wool', 'knit', 'ball'] },
  { emoji: '🧵', name: 'Thread', words: ['sew', 'needle'] },
  { emoji: '🎂', name: 'Birthday cake', words: ['party', 'sweet'] },
  { emoji: '✨', name: 'Sparkles', words: ['shiny', 'new', 'star'] },
  { emoji: '🤔', name: 'Thinking face', words: ['hmm', 'wonder'] },
  { emoji: '💯', name: 'Hundred points', words: ['100', 'perfect'] },
  { emoji: '🐢', name: 'Turtle', words: ['slow', 'animal'] },
  { emoji: '🔥', name: 'Fire', words: ['hot', 'flame'] },
  { emoji: '👏', name: 'Clapping hands', words: ['applause', 'bravo'] },
]
