import { useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'

/** The day that it is here, as the core writes one: "2026-12-31". It goes on at midnight. */
export function useToday(): string {
  return useClock(dayAt)
}
