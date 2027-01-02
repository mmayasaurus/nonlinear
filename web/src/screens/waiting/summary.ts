import { useMemo } from 'react'
import { useAnswer } from '../../store/hooks.tsx'

// How much waits for the owner. The core counts it, and no screen does that again: a count made here from
// the rows once led to an empty page, because it had what the owner had snoozed.

// The sidebar and the page share one answer, including checks whose issues haven't arrived yet.
export const top = { window: 'waiting_on_you' } as const

export function useSummary() {
  return useAnswer(top, { anyIssue: true, parts: ['asks', 'crew', 'teams'] })
}

/** How many things need the owner: open questions, notices, and work that only the owner can
    accept. Nothing as long as nobody knows. */
export function useHowManyWait(): number | undefined {
  return useSummary().answer?.waiting
}

/** How many of them each team has, by its prefix. */
export function useWaitingByTeam(): ReadonlyMap<string, number> {
  const teams = useSummary().answer?.teams
  return useMemo(() => new Map(teams), [teams])
}
