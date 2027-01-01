import { createContext } from 'react'
import type { CrewView } from '../../wire/CrewView.ts'

/** Until when a vote runs: so many hours, to the end of a day, or without an end. */
export type VoteUntil = { hours: number } | { day: string } | null

export interface VoteAsked {
  /** Names of the crew. */
  who: string[]
  until: VoteUntil
}

/** What asking for a vote needs wherever issues are changed. */
export interface AsksVotes {
  crew: readonly CrewView[]
  /** Like "2026-12-26". */
  today: string
  /** It gives back what ends with the server's answer. */
  onAsk: (issues: readonly string[], vote: VoteAsked) => Promise<unknown>
}

/** The window gives it. Without it nobody can be asked from a list. */
export const Votes = createContext<AsksVotes | null>(null)

/** The moment at which a vote ends, in the time of this Mac. A day counts to its end. */
export function endOf(until: VoteUntil, now: number): number | null {
  if (until === null) return null
  if ('hours' in until) return now + until.hours * 3_600_000
  const [year = 0, month = 1, day = 1] = until.day.split('-').map(Number)
  return new Date(year, month - 1, day + 1).getTime()
}

/** Who could vote on an issue of this team. */
export const votersOf = (crew: readonly CrewView[], team: string | undefined) =>
  crew.filter(({ teams, teams_in_trash }) => teams.length + teams_in_trash.length === 0 || (team !== undefined && teams.includes(team)))

const MOST = 3

/** Those that are ticked at first: on shift, and each of another model family, because two of one
    family make the same mistakes. */
export function suggested(crew: readonly CrewView[]): string[] {
  const here = crew.filter(({ on_shift }) => on_shift)
  return here.filter(({ family }, at) => here.findIndex((one) => one.family === family) === at).slice(0, MOST).map(({ name }) => name)
}
