import type { PieceView } from './made-of.ts'

/** Pieces of a plan that can be done side by side, in the order of the plan. */
export interface Wave {
  title: string
  sub: string
  pieces: readonly (PieceView & { number: number })[]
}

const places = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth']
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
    const beside = Math.min(agents, atOnce ?? agents)
    const later = its.length - beside
    const together = its.length > 1 && (beside === 1 ? 'one after the other' : later === 0 ? `${String(beside)} agents at once` : `${String(beside)} at once, and ${later === 1 ? `the ${places[its.length] ?? 'last'}` : `the other ${String(later)}`} after them`)
    const before = steps[i - 1]?.length ?? 0
    const others = new Set(steps.slice(0, i).flat().map(({ who }) => who))
    const agentsBefore = [...others].filter((who) => who !== 'owner').length
    // Whoever had a part in it doesn't look over the whole. If nobody else is left, that is the owner.
    const isYours = isLast && agentsBefore > 0 && its.every(({ who }) => who === 'owner') && !others.has('owner')
    const isFresh = isLast && its.every(({ who }) => !others.has(who))
    const waits = i === 0 ? '' : before === 1 ? (isLast ? 'when it is proven' : '') : `when ${numbers[before] ?? 'all of them'} are proven`
    return {
      title: i === 0 ? 'First' : isLast ? 'Last' : together !== false && beside > 1 ? 'Then, side by side' : 'Then',
      sub: isYours ? `${agentsBefore === 1 ? 'your agent' : agentsBefore === 2 ? 'both agents' : `all ${String(agentsBefore)} agents`} had a part in it, so this one is yours` : isFresh ? 'by somebody who did none of it' : together === false ? waits : together,
      pieces: its.map((piece) => ({ ...piece, number: ++number })),
    }
  })
}

/** The most steps of a plan that could be done side by side if enough agents were there. */
export const widest = (all: readonly Wave[]) => Math.max(0, ...all.map(({ pieces }) => pieces.length))

/** "Steps 2 to 4 side by side", "Steps 2 to 4, 2 at once", or nothing. `atOnce`: as for `waves`. */
export function sideBySide(all: readonly Wave[], atOnce: number | null): string {
  if (atOnce !== null && atOnce <= 1) return ''
  const parts = all.flatMap(({ pieces }) => {
    const [first, last] = [pieces[0]?.number, pieces.at(-1)?.number]
    const agents = new Set(pieces.map(({ who }) => who)).size
    const beside = Math.min(agents, atOnce ?? agents)
    if (first === undefined || last === undefined || first === last || beside < 2) return []
    const span = `${String(first)} ${last === first + 1 ? 'and' : 'to'} ${String(last)}`
    return [{ span, beside, isAll: beside === pieces.length }]
  })
  if (parts.length === 0) return ''
  if (parts.every(({ isAll }) => isAll)) return `Steps ${parts.map(({ span }) => span).join(', and ')} side by side`
  const each = parts.map(({ span, beside, isAll }) => (isAll ? `steps ${span} side by side` : `steps ${span}, ${String(beside)} at once`))
  const joined = each.join('; ')
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}`
}
