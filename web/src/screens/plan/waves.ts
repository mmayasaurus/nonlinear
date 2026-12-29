import type { PieceView } from './made-of.ts'

/** Pieces of a plan that can be done side by side, in the order of the plan. */
export interface Wave {
  title: string
  sub: string
  pieces: readonly (PieceView & { number: number })[]
}

const numbers = ['', 'one', 'both', 'all three', 'all four', 'all five', 'all six']

/** The pieces in the order in which they are done. Each comes right after the last one that it
    waits for. `atOnce`: so many work at the same time at most, or `null`. */
export function waves(pieces: readonly PieceView[], atOnce: number | null): Wave[] {
  const keys = new Set(pieces.map(({ key }) => key))
  const done = new Set<string>()
  const steps: PieceView[][] = []
  let left = [...pieces]
  while (left.length > 0) {
    const ready = left.filter(({ after }) => after.every((key) => done.has(key) || !keys.has(key)))
    // The core refuses a circle. If one came through all the same, nothing of it is hidden.
    const now = ready.length > 0 ? ready : left
    for (const { key } of now) done.add(key)
    steps.push(now)
    left = left.filter((piece) => !now.includes(piece))
  }
  let number = 0
  return steps.map((its, i) => {
    const isLast = i > 0 && i === steps.length - 1
    const agents = new Set(its.map(({ who }) => who)).size
    const together = its.length > 1 && (agents > 1 && atOnce !== 1 ? `${String(Math.min(agents, atOnce ?? agents))} agents at once` : 'one after the other')
    const before = steps[i - 1]?.length ?? 0
    const others = new Set(steps.slice(0, i).flat().map(({ who }) => who))
    const isFresh = isLast && its.every(({ who }) => !others.has(who))
    const waits = i === 0 ? '' : before === 1 ? (isLast ? 'when it is proven' : '') : `when ${numbers[before] ?? 'all of them'} are proven`
    return {
      title: i === 0 ? 'First' : isLast ? 'Last' : together !== false && agents > 1 ? 'Then, side by side' : 'Then',
      sub: isFresh ? 'by somebody who did none of it' : together === false ? waits : together,
      pieces: its.map((piece) => ({ ...piece, number: ++number })),
    }
  })
}
