import { Ago, useClock } from '../../parts/ago.tsx'

/** When somebody was last heard from: "2 min ago". Less than a minute ago is "just now". */
export function HeardAt({ at, begins = false }: { at: number; begins?: boolean }) {
  const isNow = useClock((now) => Math.abs(now - at) < 60_000)
  if (!isNow) return <Ago at={at} short />
  return begins ? 'Just now' : 'just now'
}
