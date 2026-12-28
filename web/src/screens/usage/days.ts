import { dayInWords, when } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'

/** The middle of a day of the calendar, where the Mac is. */
export function middleOf(day: string): number {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date, 12).getTime()
}

/** "Thursday, December 10", or "December 10 to December 16" for a week. */
export function dayNames(bars: readonly { from: string; to: string }[], now: number): string[] {
  const today = dayAt(now)
  return bars.map(({ from, to }) => {
    if (from !== to) return `${dayInWords(from, today, 'plain')} to ${dayInWords(to, today, 'plain')}`
    const name = dayInWords(from, today, 'date')
    return when(middleOf(from), now, 'day') === 'Today' ? `${name}, today` : name
  })
}
