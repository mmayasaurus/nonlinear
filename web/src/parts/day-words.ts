import { Chrono, configuration } from 'chrono-node/en'

const library = new Chrono(configuration.createCasualConfiguration())
const read = (text: string) => library.parse(text, new Date(2026, 0, 1, 12))[0]?.start

/** What a word stands for: as a month "jan." is 1, as a weekday "fri" is 5, and Sunday 0, as
    a count "a" is 1 and "two" is 2. It only knows small letters.

    Nothing else is asked of the library, and nothing else knows that there is one. It
    guesses generously: "today+3" is today to it, in another time zone. */
export function wordAs(kind: 'month' | 'weekday' | 'count', word: string): number {
  if (kind === 'month') return read(`${word} 1`)?.get('month') ?? NaN
  if (kind === 'weekday') return read(word)?.get('weekday') ?? NaN
  // It is asked on the first of a month.
  return (read(`in ${word} days`)?.get('day') ?? NaN) - 1
}
