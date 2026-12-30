import { useClock } from '../../parts/ago.tsx'

const MINUTE = 60_000

/** The minute that it is, by the clock of the page. For sentences that say a time: they are
    written anew when a minute is over, and not with every tick. */
export function useNow(): number {
  return useClock((now) => Math.floor(now / MINUTE) * MINUTE)
}
