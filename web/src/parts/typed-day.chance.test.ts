import { expect, test } from 'vitest'
import { typedDay } from './typed-day.ts'

// Which day a text means is worked out here once more, in a few plain lines, and with
// nothing of what typed-day.ts uses. `waysToSay` has all the ways to say one day that are
// understood. So each of them has to give that day, and whatever is taken at all has to be
// one of them.

const DAY = 86_400_000
const iso = (at: number) => new Date(at).toISOString().slice(0, 10)
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`)
const parts = (day: string) => day.split('-').map(Number) as [number, number, number]
const lastOf = (year: number, month: number) => iso(Date.UTC(year, month, 0))

const weekdays = [
  ['sunday', 'sun', 'sun.'], ['monday', 'mon', 'mon.'], ['tuesday', 'tue', 'tue.'], ['wednesday', 'wed', 'wed.'],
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
  if (much < 0) return some.map((one) => `${one} ago`)
  return some.flatMap((one) => [one, `in ${one}`, `${one} from now`]).concat(n === 0 ? some.map((one) => `${one} ago`) : [])
}

type Order = 'month first' | 'day first' | 'day first, with dots'
const orders = {
  'month first': { isDayFirst: false, hasDots: false },
  'day first': { isDayFirst: true, hasDots: false },
  'day first, with dots': { isDayFirst: true, hasDots: true },
}

function waysToSay(day: string, today: string, order: Order): Set<string> {
  const [year, month, on] = parts(day)
  const [thisYear, thisMonth] = parts(today)
  const far = (utc(day) - utc(today)) / DAY
  const names = weekdays[new Date(utc(day)).getUTCDay()] ?? []
  const all: string[] = []

  if (far === 0) all.push('today')
  if (far === 1) all.push('tomorrow', 'tmr')
  if (far === -1) all.push('yesterday')
  if (far >= 0 && far < 7) all.push(...names, ...names.map((name) => `this ${name}`))
  // January 5, 1970 was a Monday.
  const week = (one: string) => Math.floor((utc(one) / DAY - 4) / 7)
  if (week(day) - week(today) === 1) all.push(...names.map((name) => `next ${name}`))

  all.push(...lengths(far, 'day', 'd'))
  if (far % 7 === 0) all.push(...lengths(far / 7, 'week', 'w'))
  const between = (year - thisYear) * 12 + month - thisMonth
  if (monthsLater(today, between) === day) {
    all.push(...lengths(between, 'month', 'mo'))
    if (between % 12 === 0) all.push(...lengths(between / 12, 'year', 'y'))
  }
  if (far === 7) all.push('next week')
  if (between === 1 && monthsLater(today, 1) === day) all.push('next month')
  if (between === 12 && monthsLater(today, 12) === day) all.push('next year')

  // Without a year it is the first one that isn't over.
  const isFirst = (last: (year: number) => string) => {
    if (day < today) return false
    for (let before = thisYear; before < year; before++) if (last(before) >= today) return false
    return true
  }
  const two = (much: number) => String(much).padStart(2, '0')
  const needsNoYear = isFirst((other) => (lastOf(other, month).slice(8) < two(on) ? '' : `${String(other)}-${day.slice(5)}`))
  const th = `${String(on)}${on % 10 === 1 && on !== 11 ? 'st' : on % 10 === 2 && on !== 12 ? 'nd' : on % 10 === 3 && on !== 13 ? 'rd' : 'th'}`
  const dated: string[] = []
  for (const name of months[month - 1] ?? []) {
    for (const number of new Set([String(on), two(on), th])) {
      for (const one of [`${name} ${number}`, `${name}${number}`, `${number} ${name}`, `${number}${name}`, `${number} of ${name}`]) {
        if (needsNoYear) dated.push(one)
        dated.push(`${one} ${String(year)}`, `${one}, ${String(year)}`)
      }
    }
  }
  const isDayFirst = order !== 'month first'
  for (const [m, d] of [[String(month), String(on)], [two(month), two(on)], [String(month), two(on)], [two(month), String(on)]]) {
    for (const sign of ['/', '.', '-']) {
      const one = isDayFirst ? `${d ?? ''}${sign}${m ?? ''}` : `${m ?? ''}${sign}${d ?? ''}`
      if (needsNoYear && sign === '/') dated.push(one)
      if (needsNoYear && sign === '.' && order === 'day first, with dots') dated.push(one, `${one}.`)
      dated.push(`${one}${sign}${String(year)}`)
      if (sign !== '-' && year >= 2000 && year < 2100) dated.push(`${one}${sign}${String(year).slice(2)}`)
      all.push(`${String(year)}${sign}${m ?? ''}${sign}${d ?? ''}`)
    }
  }
  all.push(...dated, ...names.flatMap((name) => dated.flatMap((one) => [`${name} ${one}`, `${name}, ${one}`])))

  if (new Date(utc(day)).getUTCDay() === 5 && far >= 0 && far < 7) {
    all.push('end of week', 'end of the week', 'end of this week')
  }
  if (day === lastOf(year, month)) {
    for (const name of months[month - 1] ?? []) {
      if (isFirst((other) => lastOf(other, month))) all.push(`end of ${name}`)
      all.push(`end of ${name} ${String(year)}`)
    }
    if (between === 0) all.push('end of month', 'end of the month', 'end of this month')
    if (between === 1) all.push('end of next month')
    if (month === 12 && year === thisYear) all.push('end of year', 'end of the year', 'end of this year')
    if (month === 12 && year === thisYear + 1) all.push('end of next year')
  }
  return new Set(all)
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

test('every way to say a day gives that day, whichever day it is today', { timeout: 60_000 }, () => {
  const any = numbers(1)
  let tried = 0
  for (let i = 0; i < 1500; i++) {
    const today = someToday(any)
    const order = someOrder(any)
    // Mostly days soon, some within two years, and now and then the same day some months on.
    const day =
      any(4) === 0
        ? monthsLater(today, any(30) - 4)
        : any(4) === 0
          ? lastOf(...(parts(iso(utc(today) + any(700) * DAY)).slice(0, 2) as [number, number]))
          : iso(utc(today) + (any(2) === 0 ? any(24) - 8 : any(800) - 30) * DAY)
    const ways = [...waysToSay(day, today, order)]
    // Of each kind there is something in it. Trying all of them would take minutes.
    for (let j = 0; j < 30; j++) {
      const text = ways[any(j < 10 ? Math.min(60, ways.length) : ways.length)] ?? ''
      expect(typedDay(text, { today, order: orders[order] }), `“${text}” on ${today}, ${order}`).toBe(day)
      tried++
    }
  }
  expect(tried).toBe(45_000)
})

test('whatever is taken is one of these ways, however the words are mixed', { timeout: 60_000 }, () => {
  const any = numbers(2)
  const words = [
    'today', 'tomorrow', 'friday', 'fri', 'mon', 'sun.', 'next', 'this', 'last', 'past', 'in', 'a', 'an', 'the', 'two', 'half',
    '1', '2', '3', '12', '28', '30', '31', '2027', '2028', '27', '+', '-', '+3', '-1', '/', '.', ',', 'day', 'days', 'week', 'w', 'weeks',
    'month', 'months', 'mo', 'year', 'd', 'ago', 'from', 'now', 'after', 'before', 'and', 'of', 'end', 'end of', 'start of', 'jan',
    'february', 'may', 'dec', '3rd', '3/4', '3.4', '12/31', '2027-01-31', '5pm', 'noon', 'morning', 'at', 'to', 'quarter', 'weekend',
  ]
  let taken = 0
  for (let i = 0; i < 150_000; i++) {
    const today = someToday(any)
    const order = someOrder(any)
    let text = words[any(words.length)] ?? ''
    for (let more = any(4); more > 0; more--) text += `${any(5) === 0 ? '' : ' '}${words[any(words.length)] ?? ''}`
    const day = typedDay(text, { today, order: orders[order] })
    if (day === undefined) continue
    taken++
    expect([...waysToSay(day, today, order)], `“${text}” on ${today}, ${order}: ${day}`).toContain(text)
  }
  // It isn't quiet because nothing gets through.
  expect(taken).toBeGreaterThan(5_000)
})

test('a way to say a day with something before or behind it is none', { timeout: 60_000 }, () => {
  const any = numbers(3)
  const behind = [
    '+3', ' +3', ' + 1 week', ' - 2 days', ' after friday', ' before friday', ' last week', ' next week', ' in 2 weeks', ' 5pm',
    ' at noon', ' 17:00', ' to sunday', ' - jan 5', ' and 1 day', ' 2 days', ' or so', '?', ' utc', ' +02:00',
  ]
  const before = ['last ', 'past ', '1 week after ', '2 days before ', 'by ', 'before ', 'until ', 'about ', '+', '-', 'end of next ', 'the week of ']
  for (let i = 0; i < 1500; i++) {
    const today = someToday(any)
    const order = someOrder(any)
    const day = iso(utc(today) + (any(60) - 8) * DAY)
    const ways = [...waysToSay(day, today, order)]
    for (let j = 0; j < 20; j++) {
      const one = ways[any(j < 10 ? Math.min(60, ways.length) : ways.length)] ?? ''
      const text = any(3) === 0 ? `${before[any(before.length)] ?? ''}${one}` : `${one}${behind[any(behind.length)] ?? ''}`
      expect(typedDay(text, { today, order: orders[order] }), `“${text}” on ${today}, ${order}`).toBeUndefined()
    }
  }
})
