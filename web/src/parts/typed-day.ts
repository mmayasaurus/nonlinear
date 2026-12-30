import { CalendarDate, parseDate } from '@internationalized/date'
import { endOfMonth, friday, later, type Order } from './days.ts'

const WEEKDAY = '(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:sun|mon|tues?|wed|thu|thurs?|fri|sat)\\.?)'
const MONTH =
  '(?:january|february|march|april|may|june|july|august|september|october|november|december|(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\.?)'
const COUNTS = ['a', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?'
const YEAR = '(\\d{4})'

/** The first letters tell them apart. */
const weekdayNamed = (word: string) => ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'].indexOf(word.slice(0, 2))
const monthNamed = (word: string) =>
  1 + ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(word.slice(0, 3))
const countNamed = (word: string) => ({ an: 1, 'a couple of': 2 })[word] ?? (COUNTS.indexOf(word) || 1)

const all = (kind: string) => new RegExp(`^${kind}$`)

/** Every kind of text that is understood. Anything else is refused, however much it looks like
    a day: something that counts from another day than today, "last" and "past", a time, a
    sign of plus or minus, months together with days. Whoever adds a kind adds it to
    typed-day.chance.test.ts too. */
const kinds = {
  /** "Tomorrow", "the day after tomorrow" */
  named: all('(?:today|tmrw?|yesterday|(?:(?:the )?day after )?tomorrow)'),
  /** "Friday", "on Friday", "next Friday" */
  weekday: all(`(?:(on|this|next) )?(${WEEKDAY})`),
  /** "In 2 weeks", "2w", "a month ago", "a couple of days" */
  length: all(
    `(in )?(?:(0|[1-9]\\d{0,3}) ?(d|w|mo|days?|weeks?|months?)|(0|[1-9]\\d{0,2}) ?(y|years?)|(an|${COUNTS.join('|')}|a couple of(?= (?:day|week|month)s)) ((?:day|week|month|year)s?))( from now| from today| ago)?`,
  ),
  /** "Next week" */
  nextLength: all('next (week|month|year)'),
  /** "Jan 3", "on Sunday, 3rd of January 2027", "January first" */
  withMonth: all(
    `(?:on )?(?:(${WEEKDAY})(?:, ?| ))?(?:(${MONTH})(?: ?${DAY}| first)|(?:${DAY}(?: of | ?)|first of )(${MONTH}))(?:(?:, ?| )${YEAR})?`,
  ),
  /** "3/4", "3.4.2027" */
  inNumbers: all(`(?:(${WEEKDAY})(?:, ?| ))?(\\d{1,2})([/.-])(\\d{1,2})(?:\\3(\\d{4}|\\d\\d))?(\\.?)`),
  /** "2027-01-03" */
  yearFirst: all(`${YEAR}([/.-])(\\d{1,2})\\2(\\d{1,2})`),
  /** "End of the month", "end of February 2028" */
  endOf: all(`end of (?:(?:the |this )?(week|month|year)|next (month|year)|(${MONTH})(?: ${YEAR})?)`),
}

interface Around {
  /** "2026-12-26" */
  today: string
  /** How days in numbers are written here. By itself as in America. */
  order?: Order
  /** A day without its year is the first one from here on. */
  since?: string
}

/** The day that somebody means by "Friday", "Jan 3" or "in 2 weeks", as "2027-01-03". Nothing
    if it isn't one of the kinds above, or if there is no such day. */
export function typedDay(
  text: string,
  { today, order = { isDayFirst: false, hasDots: false }, since = today }: Around,
): string | undefined {
  const said = text.trim().toLowerCase().replace(/\s+/g, ' ')
  const thisYear = Number(today.slice(0, 4))
  const dated = (weekday: string | undefined, year: string | undefined, month: number, day: number) => {
    const meant =
      year === undefined
        ? firstSince(since, (year) => dayIn(year, month, day))
        : dayIn(Number(year.padStart(4, '20')), month, day)
    // "Monday, January 3", but that is a Sunday.
    const isOther = weekday !== undefined && meant !== undefined && weekdayOf(meant) !== weekdayNamed(weekday)
    return isOther ? undefined : meant
  }

  if (kinds.named.test(said)) return later(today, { days: said.includes('after') ? 2 : ({ yesterday: -1, today: 0 }[said] ?? 1) })

  const weekday = kinds.weekday.exec(said)
  if (weekday) {
    const [, which, name = ''] = weekday
    const ahead = (weekdayNamed(name) - weekdayOf(today) + 7) % 7
    if (which !== 'next') return later(today, { days: ahead })
    // In the week that comes after this one. Here a week begins on Monday.
    const place = (day: number) => (day + 6) % 7
    return later(today, { days: place(weekdayNamed(name)) - place(weekdayOf(today)) + 7 })
  }

  const length = kinds.length.exec(said)
  if (length) {
    const [, ahead, digits, unit, years, , word, wordUnit, way] = length
    if (ahead && way) return undefined
    const much = word === undefined ? Number(digits ?? years) : countNamed(word)
    return inLengths(today, way === ' ago' ? -much : much, unit ?? wordUnit ?? 'year')
  }

  const nextLength = kinds.nextLength.exec(said)
  if (nextLength) return inLengths(today, 1, nextLength[1] ?? '')

  const withMonth = kinds.withMonth.exec(said)
  if (withMonth) {
    const [, on, before = '', after, day, month = before, year] = withMonth
    // Without a number it is the first.
    return dated(on, year, monthNamed(month), Number(day ?? after ?? 1))
  }

  const inNumbers = kinds.inNumbers.exec(said)
  if (inNumbers) {
    const [, on, one, sign, other, year, dot] = inNumbers
    // "3-4" and "3.4" can be anything. But where days are written with dots, "3.4." is one.
    if (sign === '-' && year?.length !== 4) return undefined
    if (sign === '.' && year === undefined && !order.hasDots) return undefined
    if (dot && (sign !== '.' || year !== undefined)) return undefined
    const [month, day] = order.isDayFirst ? [other, one] : [one, other]
    return dated(on, year, Number(month), Number(day))
  }

  const yearFirst = kinds.yearFirst.exec(said)
  if (yearFirst) return dayIn(Number(yearFirst[1]), Number(yearFirst[3]), Number(yearFirst[4]))

  const endOf = kinds.endOf.exec(said)
  if (endOf) {
    const [, of, ofNext, month, year] = endOf
    // The same day as the quick choice.
    if (of === 'week') return friday(today)
    if (of === 'month') return endOfMonth(today)
    if (ofNext === 'month') return endOfMonth(later(today, { months: 1 }))
    if (month === undefined) return dayIn(ofNext ? thisYear + 1 : thisYear, 12, 31)
    const last = (year: number) => {
      const first = dayIn(year, monthNamed(month), 1)
      return first && endOfMonth(first)
    }
    return year === undefined ? firstSince(since, last) : last(Number(year))
  }
  return undefined
}

/** `unit` is "week", "weeks" or "w". A month after January 31 is the last day of February. */
function inLengths(today: string, much: number, unit: string): string {
  const units = { d: 'days', w: 'weeks', m: 'months', y: 'years' } as const
  return later(today, { [units[unit.charAt(0) as keyof typeof units]]: much })
}

function dayIn(year: number, month: number, day: number): string | undefined {
  if (!year || !month || !day || year > 9999) return undefined
  const found = new CalendarDate(year, month, day)
  return found.month === month && found.day === day ? found.toString() : undefined
}

/** The first of these days, one in each year, that isn't before `since`. */
function firstSince(since: string, inYear: (year: number) => string | undefined): string | undefined {
  const first = Number(since.slice(0, 4))
  // From one February 29 to the next it can be eight years.
  for (let year = first; year <= first + 8; year++) {
    const day = inYear(year)
    if (day !== undefined && day >= since) return day
  }
  return undefined
}

/** From 0, Sunday, to 6. */
export function weekdayOf(day: string): number {
  return parseDate(day).toDate('UTC').getUTCDay()
}
