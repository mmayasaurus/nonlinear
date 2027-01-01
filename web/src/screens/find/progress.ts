import { inNumbers } from '../../parts/number.ts'
import type { FindingProgress } from '../../wire/FindingProgress.ts'
import { counted } from '../said/said.ts'

export function progressOf({ total, done, remaining, reading }: FindingProgress) {
  if (reading && remaining === 0) return 'Reading texts…'
  if (done < total || (total > 0 && remaining === 0)) return `${inNumbers(done)} of ${counted(total, 'page')} read`
  return remaining > 0 ? `${counted(remaining, 'passage')} left to read` : 'No passages left to read'
}

export function failures(n: number) {
  return `${counted(n, 'passage')} couldn’t be read by meaning. Words still find ${n === 1 ? 'it' : 'them'}.`
}
