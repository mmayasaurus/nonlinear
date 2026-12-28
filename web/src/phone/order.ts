import { rules } from '../../../crates/wire/fixtures/order.json'
import type { Head } from '../wire/Head.ts'
import type { Kind } from '../wire/Kind.ts'
import type { Mark } from '../wire/Mark.ts'
import type { Verdict } from '../wire/Verdict.ts'

function row({ way, series, n, piece: [piece, of] }: Head, kind: Kind): keyof typeof rules {
  if (way === 'to_all') return 'refuse'
  if (way === 'to_phone' && kind === 'cancelled') return 'cancelled'
  if (series === 0 && piece === 1 && of === 1) {
    if (kind === 'check' && way === 'to_phone' && n === 1) return 'next'
    if (kind === 'place' && n === (way === 'to_phone' ? 2 : 1)) return 'next'
  }
  if (way === 'to_mac' && kind === 'mail' && series === 0) return 'next'
  if (way === 'to_phone' && series > 0) {
    if (kind === 'whole') return piece === 1 ? 'first' : 'next'
    if (kind === 'step' || kind === 'file') return 'next'
  }
  return 'refuse'
}

// Judge only after opening. Keep the last mark separately for each direction.
// A gap can also mean a kind that never belongs here. Only ask for a
// whole when a piece or step is missing.
export function judge(last: Mark, head: Head, kind: Kind): Verdict {
  const column = head.series < last.series ? 0
    : head.series > last.series ? 4
    : head.n <= last.n ? 1
    : head.n === last.n + 1 ? 2 : 3
  return rules[row(head, kind)][column] as Verdict
}
