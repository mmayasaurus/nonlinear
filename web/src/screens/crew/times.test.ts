import { describe, expect, it } from 'vitest'
import { atTyped, beginsTime, sinceChoices, typedTime, untilChoices, untilSaid } from './times.ts'

const at = (hour: number, minute = 0, day = 29) => new Date(2026, 11, day, hour, minute).getTime()
const offered = (now: number) => untilChoices(now).map(({ name, note }) => `${name} ${note}`.trim())

describe('how long something is paused', () => {
  it('says each time as the clock on the wall will', () => {
    expect(offered(at(14, 55))).toEqual([
      'For 1 hour Until 3:55 PM', 'Until this evening 6:00 PM', 'Until tomorrow morning 9:00 AM', 'Until a time of my own', 'Until I say “Go on”',
    ])
    expect(untilChoices(at(14, 55)).map((one) => one.at)).toEqual([at(15, 55), at(18), at(9, 0, 30), undefined, null])
  })

  it('offers no evening that is over', () => {
    expect(offered(at(18))).not.toContain('Until this evening 6:00 PM')
    expect(offered(at(17, 59))).toContain('Until this evening 6:00 PM')
  })

  it('means the morning that comes next, also at night', () => {
    const [morning] = untilChoices(at(1, 30)).filter(({ id }) => id === 'morning')
    expect(morning).toMatchObject({ name: 'Until this morning', at: at(9) })
  })

  it('goes on to the right hour when the clocks change', () => {
    const before = new Date(2027, 2, 13, 20).getTime()
    expect(untilChoices(before).find(({ id }) => id === 'morning')?.at).toBe(new Date(2027, 2, 14, 9).getTime())
  })

  it('says the end so that it fits behind “until”', () => {
    expect([untilSaid(at(18), at(14)), untilSaid(at(9, 0, 30), at(14)), untilSaid(at(9, 0, 31), at(14)), untilSaid(null, at(14))]).toEqual([
      '6:00 PM', 'tomorrow at 9:00 AM', 'Thursday at 9:00 AM', 'you say “Go on”',
    ])
  })
})

describe('a time that somebody types', () => {
  it.each([['6:30 PM', 1110], ['6pm', 1080], ['6 p.m.', 1080], ['18:30', 1110], ['12 am', 0], ['12:15 pm', 735], ['noon', 720], [' Midnight ', 0], ['0:05', 5]])('%s', (text, minutes) => {
    expect(typedTime(text)).toBe(minutes)
  })
  it.each(['', '6', '25:00', '13 pm', '0 am', '6:60', 'later', '6:3'])('“%s” is none', (text) => {
    expect(typedTime(text)).toBeUndefined()
  })
  it('is no mistake while somebody is in the middle of it', () => {
    expect(['6', '18', '6:', '6:3', 'no', 'mid'].map(beginsTime)).toEqual(Array(6).fill(true))
    expect(['', '6 pm', '18:30', 'six', '6:99', '123', 'later'].map(beginsTime)).toEqual(Array(7).fill(false))
  })
  it('stands on its day', () => {
    expect(atTyped('2026-12-30', '9 am')).toBe(at(9, 0, 30))
    expect(atTyped('2026-12-30', '9')).toBeUndefined()
  })
})

it('since when: by the clock, with the words for it beside', () => {
  expect(sinceChoices(at(14, 55)).map(({ name, note }) => `${name}: ${note}`)).toEqual([
    'Today, 1:55 PM: An hour ago', 'Today, 11:55 AM: 3 hours ago', 'Today, 12:00 AM: All of today', 'Yesterday, 12:00 AM: Yesterday and today',
  ])
})
