import { expect, test } from 'vitest'
import { typedDay } from './typed-day.ts'

// Which day a text means is worked out here once more, in a few plain lines, and with
// nothing of what typed-day.ts uses. `waysToSay` has all the ways to say one day that are
// understood. So each of them has to give that day, and whatever is taken at all has to be
// one of them.

const night = process.env['NIGHT'] === '1'
const DAY = 86_400_000
const iso = (at: number) => new Date(at).toISOString().slice(0, 10)
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`)
const parts = (day: string) => day.split('-').map(Number) as [number, number, number]
const lastOf = (year: number, month: number) => iso(Date.UTC(year, month, 0))

const weekdays = [
  ['sunday', 'sun', 'sun.'], ['monday', 'mon', 'mon.'], ['tuesday', 'tue', 'tue.', 'tues', 'tues.'], ['wednesday', 'wed', 'wed.'],
  ['thursday', 'thu', 'thu.', 'thur', 'thur.', 'thurs', 'thurs.'], ['friday', 'fri', 'fri.'], ['saturday', 'sat', 'sat.'],
]
const months = [
  ['january', 'jan', 'jan.'], ['february', 'feb', 'feb.'], ['march', 'mar', 'mar.'], ['april', 'apr', 'apr.'], ['may'],
  ['june', 'jun', 'jun.'], ['july', 'jul', 'jul.'], ['august', 'aug', 'aug.'],
  ['september', 'sep', 'sep.', 'sept', 'sept.'], ['october', 'oct', 'oct.'], ['november', 'nov', 'nov.'],
  ['december', 'dec', 'dec.'],
]
const small = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']

/** So many months later. What the month doesn't have is its last day. */
function monthsLater(day: string, much: number): string {
  const [year, month, on] = parts(day)
  const first = new Date(Date.UTC(year, month - 1 + much, 1))
  const last = lastOf(first.getUTCFullYear(), first.getUTCMonth() + 1)
  return `${last.slice(0, 8)}${String(Math.min(on, Number(last.slice(8)))).padStart(2, '0')}`
}

function lengths(much: number, unit: string, short: string): string[] {
  const n = Math.abs(much)
  const some = [`${String(n)} ${unit}`, `${String(n)} ${unit}s`, `${String(n)}${unit}`, `${String(n)}${unit}s`, `${String(n)}${short}`, `${String(n)} ${short}`]
  for (const word of [small[n] ?? '', ...(n === 1 ? ['a', 'an'] : [])]) {
    if (word) some.push(`${word} ${unit}`, `${word} ${unit}s`)
  }
  if (n === 2 && unit !== 'year') some.push(`a couple of ${unit}s`)
  if (much < 0) return some.map((one) => `${one} ago`)
  return some.flatMap((one) => [one, `in ${one}`, `${one} from now`, `${one} from today`]).concat(n === 0 ? some.map((one) => `${one} ago`) : [])
}

type Order = 'month first' | 'day first' | 'day first, with dots'
const orders = {
  'month first': { isDayFirst: false, hasDots: false },
  'day first': { isDayFirst: true, hasDots: false },
  'day first, with dots': { isDayFirst: true, hasDots: true },
}

/** By kind. Some have thousands, so each kind is only made when it is asked for. */
function waysToSay(day: string, today: string, order: Order): (() => string[])[] {
  const [year, month, on] = parts(day)
  const [thisYear, thisMonth] = parts(today)
  const far = (utc(day) - utc(today)) / DAY
  const names = weekdays[new Date(utc(day)).getUTCDay()] ?? []

  const named = { '0': ['today'], '1': ['tomorrow', 'tmr', 'tmrw'], '2': ['day after tomorrow', 'the day after tomorrow'], '-1': ['yesterday'] }[String(far)] ?? []
  const byWeekday: string[] = []
  if (far >= 0 && far < 7) byWeekday.push(...names, ...names.flatMap((name) => [`this ${name}`, `on ${name}`]))
  // January 5, 1970 was a Monday.
  const week = (one: string) => Math.floor((utc(one) / DAY - 4) / 7)
  if (week(day) - week(today) === 1) byWeekday.push(...names.map((name) => `next ${name}`))

  const inDays = lengths(far, 'day', 'd')
  const inMore: string[] = far % 7 === 0 ? lengths(far / 7, 'week', 'w') : []
  const between = (year - thisYear) * 12 + month - thisMonth
  if (monthsLater(today, between) === day) {
    inMore.push(...lengths(between, 'month', 'mo'))
    if (between % 12 === 0) inMore.push(...lengths(between / 12, 'year', 'y'))
  }
  const next: string[] = []
  if (far === 7) next.push('next week')
  if (between === 1 && monthsLater(today, 1) === day) next.push('next month')
  if (between === 12 && monthsLater(today, 12) === day) next.push('next year')

  // Without a year it is the first one that isn't over.
  const isFirst = (last: (year: number) => string) => {
    if (day < today) return false
    for (let before = thisYear; before < year; before++) if (last(before) >= today) return false
    return true
  }
  const two = (much: number) => String(much).padStart(2, '0')
  const needsNoYear = isFirst((other) => (lastOf(other, month).slice(8) < two(on) ? '' : `${String(other)}-${day.slice(5)}`))
  // Whoever writes "3th" means the third.
  const dated = () => {
    const all: string[] = []
    for (const name of months[month - 1] ?? []) {
      const ones = on === 1 ? [`${name} first`, `first of ${name}`] : []
      for (const number of new Set([String(on), two(on), ...['st', 'nd', 'rd', 'th'].map((th) => `${String(on)}${th}`)])) {
        ones.push(`${name} ${number}`, `${name}${number}`, `${number} ${name}`, `${number}${name}`, `${number} of ${name}`)
      }
      for (const one of ones) {
        if (needsNoYear) all.push(one)
        all.push(`${one} ${String(year)}`, `${one}, ${String(year)}`, `${one},${String(year)}`)
      }
    }
    return all
  }
  const written = [[String(month), String(on)], [two(month), two(on)], [String(month), two(on)], [two(month), String(on)]] as const
  const inNumbers = () => {
    const all: string[] = []
    const isDayFirst = order !== 'month first'
    for (const [m, d] of written) {
      for (const sign of ['/', '.', '-']) {
        const one = isDayFirst ? `${d}${sign}${m}` : `${m}${sign}${d}`
        if (needsNoYear && sign === '/') all.push(one)
        if (needsNoYear && sign === '.' && order === 'day first, with dots') all.push(one, `${one}.`)
        all.push(`${one}${sign}${String(year)}`)
        if (sign !== '-' && year >= 2000 && year < 2100) all.push(`${one}${sign}${String(year).slice(2)}`)
      }
    }
    return all
  }
  const yearFirst = () =>
    written.flatMap(([m, d]) => ['/', '.', '-'].map((sign) => `${String(year)}${sign}${m}${sign}${d}`))
  const withWeekday = (some: string[]) => names.flatMap((name) => some.flatMap((one) => [`${name} ${one}`, `${name}, ${one}`, `${name},${one}`]))
  const ends: string[] = []

  if (new Date(utc(day)).getUTCDay() === 5 && far >= 0 && far < 7) {
    ends.push('end of week', 'end of the week', 'end of this week')
  }
  if (day === lastOf(year, month)) {
    for (const name of months[month - 1] ?? []) {
      if (isFirst((other) => lastOf(other, month))) ends.push(`end of ${name}`)
      ends.push(`end of ${name} ${String(year)}`)
    }
    if (between === 0) ends.push('end of month', 'end of the month', 'end of this month')
    if (between === 1) ends.push('end of next month')
    if (month === 12 && year === thisYear) ends.push('end of year', 'end of the year', 'end of this year')
    if (month === 12 && year === thisYear + 1) ends.push('end of next year')
  }
  return [
    () => named, () => byWeekday, () => inDays, () => inMore, () => next, () => ends, yearFirst,
    dated, () => withWeekday(dated()), inNumbers, () => withWeekday(inNumbers()),
    () => [...dated(), ...withWeekday(dated())].map((one) => `on ${one}`),
  ]
}

/** Always the same numbers, so that the test finds today what it found yesterday. */
function numbers(seed: number) {
  let state = seed
  return (below: number) => {
    state = (state + 0x6d2b79f5) | 0
    let bits = Math.imul(state ^ (state >>> 15), 1 | state)
    bits = (bits + Math.imul(bits ^ (bits >>> 7), 61 | bits)) ^ bits
    return Math.floor((((bits ^ (bits >>> 14)) >>> 0) / 2 ** 32) * below)
  }
}

/** Days on which counting is hard: the ends of months, February in leap years and others,
    the turn of the year. And any others. */
function someToday(any: (below: number) => number): string {
  const year = 2024 + any(12)
  const month = 1 + any(12)
  return any(3) === 0
    ? iso(Date.UTC(year, 0, 1) + any(365) * DAY)
    : iso(utc(any(2) === 0 ? lastOf(year, month) : lastOf(year, any(2) === 0 ? 1 : 12)) + (any(5) - 2) * DAY)
}
const someOrder = (any: (below: number) => number): Order =>
  (Object.keys(orders) as Order[])[any(3)] ?? 'month first'
/** Days soon, days within two years, the same day some months on, and the ends of months. */
function someDay(any: (below: number) => number, today: string): string {
  const [year, month] = parts(today)
  switch (any(6)) {
    case 0:
      return iso(utc(today) + (any(11) - 2) * DAY)
    case 1:
      return iso(utc(today) + (any(800) - 30) * DAY)
    case 2:
      return monthsLater(today, any(30) - 4)
    case 3:
      return lastOf(year, month + any(14))
    case 4:
      return `${lastOf(year, month + any(14)).slice(0, 8)}01`
    default:
      return lastOf(year + any(3), 12)
  }
}
/** One of the ways. Each kind comes as often as the others, however many there are of it. */
function oneWay(any: (below: number) => number, ways: (() => string[])[]): string {
  let kind: string[] = []
  while (kind.length === 0) kind = ways[any(ways.length)]?.() ?? []
  return kind[any(kind.length)] ?? ''
}

test('every way to say a day gives that day, whichever day it is today', { timeout: 60_000 }, () => {
  const any = numbers(1)
  for (let i = 0; i < (night ? 2000 : 200); i++) {
    const today = someToday(any)
    const order = someOrder(any)
    const day = someDay(any, today)
    const ways = waysToSay(day, today, order)
    for (let j = 0; j < 30; j++) {
      const text = oneWay(any, ways)
      expect(typedDay(text, { today, order: orders[order] }), `“${text}” on ${today}, ${order}`).toBe(day)
    }
  }
})

test('whatever is taken is one of these ways, however the words are mixed', { timeout: 60_000 }, () => {
  const any = numbers(2)
  const words = [
    'today', 'tomorrow', 'friday', 'fri', 'mon', 'sun.', 'next', 'this', 'last', 'past', 'in', 'a', 'an', 'the', 'two', 'half',
    '1', '2', '3', '12', '28', '30', '31', '2027', '2028', '27', '+', '-', '+3', '-1', '/', '.', ',', 'day', 'days', 'week', 'w', 'weeks',
    'month', 'months', 'mo', 'year', 'd', 'ago', 'from now', 'from today', 'after', 'before', 'and', 'of', 'end', 'end of', 'start of', 'jan',
    'february', 'may', 'dec', '3rd', '3/4', '3.4', '12/31', '2027-01-31', '5pm', 'noon', 'morning', 'at', 'to', 'quarter', 'weekend',
    'on', 'first', 'first of', 'couple of', 'a couple of', 'tmrw', 'day after', 'second',
  ]
  const word = () => words[any(words.length)] ?? ''
  let taken = 0
  for (let i = 0; i < (night ? 100_000 : 10_000); i++) {
    const today = someToday(any)
    const order = someOrder(any)
    let text = word()
    if (any(2) === 0) {
      for (let more = any(4); more > 0; more--) text += `${any(5) === 0 ? '' : ' '}${word()}`
    } else {
      // A way to say it, with one word more, less or another.
      const way = oneWay(any, waysToSay(someDay(any, today), today, order)).split(' ')
      way.splice(any(way.length + 1), any(2), ...(any(3) === 0 ? [] : [text]))
      text = way.join(' ')
    }
    const day = typedDay(text, { today, order: orders[order] })
    if (day === undefined) continue
    taken++
    const isOne = waysToSay(day, today, order).some((kind) => kind().includes(text))
    expect(isOne, `“${text}” on ${today}, ${order}: ${day}`).toBe(true)
  }
  // It isn't quiet because nothing gets through.
  expect(taken).toBeGreaterThan(night ? 5_000 : 500)
})

test('a way to say a day with something before or behind it is none', { timeout: 60_000 }, () => {
  const any = numbers(3)
  const behind = [
    '+3', ' +3', ' + 1 week', ' - 2 days', ' after friday', ' before friday', ' last week', ' next week', ' in 2 weeks', ' 5pm',
    ' at noon', ' 17:00', ' to sunday', ' - jan 5', ' and 1 day', ' 2 days', ' or so', '?', ' utc', ' +02:00',
  ]
  const before = ['last ', 'past ', '1 week after ', '2 days before ', 'by ', 'before ', 'until ', 'about ', '+', '-', 'end of next ', 'the week of ']
  for (let i = 0; i < (night ? 30_000 : 3_000); i++) {
    const today = someToday(any)
    const order = someOrder(any)
    const one = oneWay(any, waysToSay(someDay(any, today), today, order))
    const text = any(3) === 0 ? `${before[any(before.length)] ?? ''}${one}` : `${one}${behind[any(behind.length)] ?? ''}`
    expect(typedDay(text, { today, order: orders[order] }), `“${text}” on ${today}, ${order}`).toBeUndefined()
  }
})
