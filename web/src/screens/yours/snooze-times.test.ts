import { expect, test } from 'vitest'
import { againFrom, asked, backOn, morningOf, snoozeChoices, untilWords, zoneNow } from './snooze-times.ts'

const VIENNA = 'Europe/Vienna'
const NEW_YORK = 'America/New_York'
/** Wednesday, December 16, 2026, at this time in Vienna, where it is one hour ahead in winter. */
const at = (time: string, day = '2026-12-16') => Date.parse(`${day}T${time}:00+01:00`)
const said = (now: number, zone = VIENNA) => snoozeChoices(now, zone).map(({ name, says }) => `${name} ${says}`)

test('later today, tomorrow and Monday, each with its time', () => {
  expect(said(at('14:20'))).toEqual(['Later today 5:00 PM', 'Tomorrow Thu, 8:00 AM', 'Monday Dec 21, 8:00 AM'])
  expect(snoozeChoices(at('14:20'), VIENNA).map((one) => one.at)).toEqual([at('17:00'), at('08:00', '2026-12-17'), at('08:00', '2026-12-21')])
})

test('it goes by the time zone of the Mac', () => {
  // It is 8:20 in the morning there.
  expect(snoozeChoices(at('14:20'), NEW_YORK)[0]?.at).toBe(Date.parse('2026-12-16T17:00:00-05:00'))
  // And still Tuesday, when it is Wednesday in Vienna already.
  expect(said(at('02:00'), NEW_YORK)).toEqual(['Tomorrow Wed, 8:00 AM', 'Monday Dec 21, 8:00 AM'])
})

test('the zone is the one that the Mac has now, also after a journey', () => {
  const before = process.env['TZ']
  try {
    process.env['TZ'] = VIENNA
    expect(zoneNow()).toBe(VIENNA)
    process.env['TZ'] = NEW_YORK
    expect(zoneNow()).toBe(NEW_YORK)
  } finally {
    if (before === undefined) delete process.env['TZ']
    else process.env['TZ'] = before
  }
})

test('after five there is no later today, not even at five itself', () => {
  expect(said(at('16:59'))).toHaveLength(3)
  expect(said(at('17:00'))).toEqual(['Tomorrow Thu, 8:00 AM', 'Monday Dec 21, 8:00 AM'])
})

test('on a Monday it is the next one, and on a Sunday it is tomorrow and stands there once', () => {
  expect(said(at('09:00', '2026-12-21')).at(-1)).toBe('Monday Dec 28, 8:00 AM')
  expect(said(at('09:00', '2026-12-20'))).toEqual(['Later today 5:00 PM', 'Tomorrow Mon, 8:00 AM'])
})

test('eight in the morning is eight, also after the clocks have changed in the night', () => {
  const before = Date.parse('2027-03-27T14:00:00+01:00')
  expect(snoozeChoices(before, VIENNA)[1]?.at).toBe(Date.parse('2027-03-28T08:00:00+02:00'))
  expect(morningOf('2027-10-31', VIENNA)).toBe(Date.parse('2027-10-31T08:00:00+01:00'))
})

test('until when, as the page, a line of the list and a fact say it', () => {
  // `when` goes by the zone of the machine, so the times here do too.
  const now = new Date(2026, 11, 16, 14, 20).getTime()
  const monday = new Date(2026, 11, 21, 8).getTime()
  const today = new Date(2026, 11, 16, 17).getTime()
  expect(untilWords(monday, now)).toEqual({ long: 'until Monday, December 21', short: 'until December 21' })
  expect(untilWords(today, now)).toEqual({ long: 'until 5:00 PM today', short: 'until 5:00 PM' })
  expect(untilWords(null, now)).toEqual({ long: 'until you unsnooze', short: 'until you unsnooze' })
})

test('the question says it as one would', () => {
  const now = new Date(2026, 11, 16, 14, 20).getTime()
  const day = (on: number, hour = 8) => new Date(2026, 11, on, hour).getTime()
  expect(asked('TST-14', day(16, 17), now)).toBe('Snooze TST-14 until 5:00 PM?')
  expect(asked('TST-14', day(17), now)).toBe('Snooze TST-14 until tomorrow?')
  expect(asked('TST-14', day(21), now)).toBe('Snooze TST-14 until Monday?')
  expect(asked('TST-14', day(28), now)).toBe('Snooze TST-14 until December 28?')
  expect(asked('TST-14', null, now)).toBe('Snooze TST-14 until you unsnooze it?')
})

test('a day that somebody picks: eight in the morning, today still the evening, and nothing that is over', () => {
  expect(backOn('2026-12-28', at('14:20'), VIENNA)).toBe(at('08:00', '2026-12-28'))
  expect(backOn('2026-12-16', at('14:20'), VIENNA)).toBe(at('17:00'))
  expect(backOn('2026-12-16', at('07:20'), VIENNA)).toBe(at('08:00'))
  expect(backOn('2026-12-16', at('17:20'), VIENNA)).toBeNull()
  expect(backOn('2026-12-15', at('14:20'), VIENNA)).toBeNull()
})

test('a weekday alone means the next one, and never the one after a week', () => {
  const now = (hour: number) => new Date(2026, 11, 14, hour).getTime()
  const on = (day: number) => new Date(2026, 11, day, 8).getTime()
  for (const hour of [9, 21]) {
    expect(asked('TST-14', on(20), now(hour))).toBe('Snooze TST-14 until Sunday?')
    // It is a Monday, and so is the day in question.
    expect(asked('TST-14', on(21), now(hour))).toBe('Snooze TST-14 until December 21?')
    expect(againFrom(on(18), now(hour))).toMatch(/^From Friday on, agents/)
    expect(againFrom(on(21), now(hour))).toMatch(/^From December 21 on, agents/)
  }
  expect(againFrom(new Date(2027, 5, 14, 8).getTime(), now(9))).toMatch(/^From June 14 on, agents/)
  expect(againFrom(on(15), now(9))).toMatch(/^From tomorrow on, agents/)
  expect(againFrom(new Date(2026, 11, 14, 17).getTime(), now(9))).toMatch(/^From 5:00 PM on, agents/)
  expect(againFrom(null, now(9))).toMatch(/^Once you unsnooze it, agents/)
})
