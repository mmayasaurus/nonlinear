import type { CrewTalk } from '../../wire/CrewTalk.ts'
import type { TalkChange } from './agent-talk.tsx'
import type { Talk, TalkNumbers } from '../rooms/made-of.ts'

// "Talk between agents": its four steps and the numbers behind them, in words.

/** What the steps begin with. Whoever has other numbers reads those at the step that is on. */
const usual: Record<Talk, Pick<TalkNumbers, 'an_hour' | 'rounds'>> = {
  off: { an_hour: 0, rounds: 0 }, little: { an_hour: 6, rounds: 3 }, more: { an_hour: 20, rounds: 6 }, free: { an_hour: null, rounds: null },
}
export function changedTalk(from: CrewTalk, change: TalkChange): CrewTalk {
  if ('everybody' in change) return { ...from, ...change }
  if ('numbers' in change) return { ...from, numbers: { ...from.numbers, ...change.numbers } }
  return { ...from, talk: change.talk, numbers: change.talk === 'off' ? from.numbers : { ...from.numbers, ...usual[change.talk] } }
}

export const stepNames: Readonly<Record<Talk, string>> = { off: 'Off', little: 'A little', more: 'More', free: 'As much as they like' }

const times = (count: number) => (count === 1 ? 'once' : `${String(count)} times`)

/** What a step means. `now` is the one that is on, with the numbers as they are. */
export function stepSaid(step: Talk, now: { talk: Talk; numbers: Pick<TalkNumbers, 'an_hour' | 'rounds'> }): string {
  if (step === 'off') return 'An agent hears only from you. What others write waits until it looks.'
  const { an_hour: hour, rounds } = step === now.talk ? now.numbers : usual[step]
  if (hour === null && rounds === null) return 'Nothing is held back. Two agents can use up a plan this way.'
  const often = hour === null ? 'As often as they like' : `Up to ${times(hour)} an hour`
  if (step === 'little' && rounds !== null) return `${often}. After ${times(rounds)} back and forth, two agents decide or ask you.`
  return rounds === null ? `${often}, and back and forth without an end.` : `${often}, and ${times(rounds)} back and forth.`
}

interface NumberLine {
  id: keyof TalkNumbers
  name: string
  /** What is offered beside one's own number. */
  usual: readonly number[]
  say: (count: number) => string
  /** What `null` is called here. */
  none: string
  /** The question for one's own number, and what stands behind the field. */
  ask: string
  unit: string
  most?: number
}
const plural = (count: number, one: string) => `${count.toLocaleString('en-US')} ${count === 1 ? one : `${one}s`}`

/** In the order in which they stand. */
export const numberLines: readonly NumberLine[] = [
  { id: 'an_hour', name: 'Notifications from other agents per hour', usual: [3, 6, 20], say: (n) => `${times(n)} an hour`, none: 'No limit', ask: 'How many times an hour?', unit: 'times an hour' },
  { id: 'rounds', name: 'Maximum exchanges between two agents', usual: [2, 3, 6], say: times, none: 'No limit', ask: 'How many times?', unit: 'times' },
  { id: 'names', name: 'Names in one message at most', usual: [1, 3, 5], say: String, none: 'No limit', ask: 'How many names?', unit: 'names' },
  { id: 'letters', name: 'Longest message of an agent', usual: [1000, 2000, 5000], say: (n) => plural(n, 'letter'), none: 'No limit', ask: 'How many letters?', unit: 'letters' },
  { id: 'nearly', name: 'Limit notifications to your messages when plan usage reaches', usual: [80, 90, 95], say: (n) => `${String(n)}% used`, none: 'Never', ask: 'How much of the plan?', unit: '% used', most: 100 },
  { id: 'remind_after', name: 'Reminds an agent of a message of yours', usual: [10, 30, 60], say: (n) => `Once, after ${plural(n, 'minute')}`, none: 'Never', ask: 'After how many minutes?', unit: 'minutes' },
  { id: 'out_after', name: 'A resting agent counts as out of plan after', usual: [3, 6, 12], say: (n) => plural(n, 'hour'), none: 'Never', ask: 'After how many hours?', unit: 'hours' },
]

/** A whole number that somebody typed, from 1 on: "2,000" too. Nothing if it is none. */
export function typedNumber(text: string, most = Number.MAX_SAFE_INTEGER): number | undefined {
  const bare = text.trim().replace(/^(\d{1,3})((?:,\d{3})+)$/, (all) => all.replaceAll(',', ''))
  if (!/^\d+$/.test(bare)) return undefined
  const count = Number(bare)
  return count >= 1 && count <= most ? count : undefined
}

/** Under "Today": how often one was told, and how many of these it read. */
export function heardSaid({ told, read }: { told: number; read: number }): string {
  if (told === 1) return read === 0 ? 'Told once, didn’t read it' : 'Told once, read it'
  return `Told ${String(told)} times, read ${read === 0 ? 'none' : String(read)}`
}
