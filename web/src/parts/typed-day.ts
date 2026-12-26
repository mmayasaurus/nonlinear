import { CalendarDate, parseDate } from '@internationalized/date'
import { Chrono, configuration } from 'chrono-node/en'
import { noonOf } from './ago.tsx'

const english = new Chrono(configuration.createCasualConfiguration())
/** Only for days in numbers. Of "Dec 25" it makes December 2025. */
const dayFirst = new Chrono(configuration.createCasualConfiguration(true))

interface Around {
  /** "2026-12-26" */
  today: string
  /** "3/4" is April 3, as in most regions, and not March 4. */
  isDayFirst?: boolean
  /** A day without its year is the first one from here on. */
  since?: string
}

/** The day that somebody means by "Friday", "Jan 3" or "in 2 weeks", as "2027-01-03". Nothing
    if a part of the text isn't understood, or if it says more or less than one day. */
export function typedDay(text: string, { today, isDayFirst = false, since = today }: Around): string | undefined {
  const said = text.trim()
  const now = parseDate(today)
  const read = (from: CalendarDate) => {
    const reader = isDayFirst && /\d\s*[/.-]\s*\d/.test(said) ? dayFirst : english
    // It looks ahead even for "last Friday".
    const forwardDate = !/^(last|past)\b/i.test(said)
    return reader.parse(said, new Date(noonOf(from.toString()) ?? NaN), { forwardDate })
  }

  const [found] = read(now)
  if (!found || found.end || found.text.length !== said.length) return undefined
  const { start } = found
  // Noon is what it was asked at. Any other hour is one that somebody said.
  if (start.isCertain('hour') || start.get('hour') !== 12) return undefined

  if (start.isCertain('day') || start.isCertain('weekday')) {
    const isWithoutYear = start.isCertain('day') && !start.isCertain('year')
    const day = dayOf(start)
    const meant = day && isWithoutYear ? nextOf(day, parseDate(since)) : day
    if (!meant) return undefined
    // "Monday, January 3", but that is a Sunday.
    if (start.isCertain('weekday') && start.isCertain('day') && start.get('weekday') !== weekdayOf(meant)) {
      return undefined
    }
    return meant.toString()
  }

  // "In 3 months", but not "March" or "March 2027", which aren't days. One month after
  // January 31 is the last day of February, so it counts the months from the first of one.
  if (!found.tags().has('result/relativeDate')) return undefined
  const month = read(now.set({ day: 1 }))[0]
  const day = month && dayOf(month.start)
  return day?.set({ day: now.day }).toString()
}

type Read = ReturnType<Chrono['parse']>[number]['start']

function dayOf(read: Read): CalendarDate | undefined {
  const [year, month, day] = [read.get('year'), read.get('month'), read.get('day')]
  if (!year || !month || !day || year > 9999) return undefined
  return new CalendarDate(year, month, day)
}

/** The same day of the same month, in the first year in which it isn't before `since`. */
function nextOf({ month, day }: CalendarDate, since: CalendarDate): CalendarDate | undefined {
  // From one February 29 to the next it can be eight years.
  for (let year = since.year; year <= since.year + 8; year++) {
    const found = new CalendarDate(year, month, day)
    if (found.day === day && found.compare(since) >= 0) return found
  }
  return undefined
}

function weekdayOf(day: CalendarDate): number {
  return day.toDate('UTC').getUTCDay()
}
