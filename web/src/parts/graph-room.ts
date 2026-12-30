import { daysTo, later } from './days.ts'

// Where the things of a graph stand. Only sums, so that they can be tried without a page.

/** The round numbers for the lines behind it: 0 and one or two more. */
export function steps(most: number): number[] {
  if (most < 1) return [0, 1]
  let step = 1
  // 1, 2, 5, 10, 20, 50 and so on.
  for (let i = 0; most / step >= 3; i++) step = ([1, 2, 5][i % 3] ?? 1) * 10 ** Math.floor(i / 3)
  return Array.from({ length: Math.floor(most / step) + 1 }, (_, i) => i * step)
}

/** How far to the right a day stands, from 0 to 1. `until`: there is room until that day. */
export function placeOf(day: string, days: readonly string[], until?: string): number {
  const first = days[0] ?? day
  const span = daysTo(until ?? days.at(-1) ?? day, first)
  return span <= 0 ? 1 : daysTo(day, first) / span
}

/** Two dates that are closer than this would lie over each other. */
const ROOM = 0.2

/** Which days are named below it: the last one, where it ends, the first one, and some in steps of
    whole weeks. */
export function datesBelow(days: readonly string[], until?: string): string[] {
  const [first, last] = [days[0], days.at(-1)]
  if (first === undefined || last === undefined) return []
  const span = daysTo(last, first)
  const every = Math.max(1, Math.ceil((span * ROOM) / 7)) * 7
  const between = until === undefined ? Array.from({ length: Math.floor(span / every) }, (_, i) => later(first, { days: (i + 1) * every })) : []
  const named: string[] = []
  for (const day of [last, until ?? last, first, ...between]) {
    const at = placeOf(day, days, until)
    if (named.every((one) => Math.abs(placeOf(one, days, until) - at) >= ROOM)) named.push(day)
  }
  return named.sort()
}

/** Moves the names at the end of the lines away from each other, as little as it can. `wanted` are
    their places from the bottom, the highest first. They stay between 0 and `most`. */
export function apart(wanted: readonly number[], gap: number, most: number): number[] {
  // With the gaps taken out, none may be higher than the one before it. Those that are share a place.
  const groups: { sum: number; count: number }[] = []
  for (const [i, one] of wanted.entries()) {
    let group = { sum: one + i * gap, count: 1 }
    for (let above = groups.at(-1); above && above.sum / above.count < group.sum / group.count; above = groups.at(-1)) {
      groups.pop()
      group = { sum: above.sum + group.sum, count: above.count + group.count }
    }
    groups.push(group)
  }
  const least = (wanted.length - 1) * gap
  return groups
    .flatMap(({ sum, count }) => Array.from({ length: count }, () => Math.max(least, Math.min(most, sum / count))))
    .map((one, i) => one - i * gap)
}

/** On which line a press at the number `n` is: the lowest one that isn't below it. `lines` stand from
    the top to the bottom, so of two at the same height the later one is the lower one. */
export function bandAt(lines: readonly { id: string; high: readonly (number | null)[] }[], at: number, n: number): string | undefined {
  const known = lines.flatMap(({ id, high }, place) => {
    const one = high[at]
    return one === null || one === undefined ? [] : [{ id, high: one, place }]
  })
  const over = known.filter(({ high }) => high >= n).sort((one, other) => one.high - other.high || other.place - one.place)
  return (over[0] ?? known.sort((one, other) => other.high - one.high)[0])?.id
}
