import { afterEach, describe, expect, it, vi } from 'vitest'
import { readOwnTime } from './own-time.tsx'
import { atTyped, beginsTime, sinceChoices, sinceSaid, typedTimes, untilChoices, untilSaid } from './times.ts'

afterEach(() => { vi.unstubAllEnvs() })

const at = (hour: number, minute = 0, day = 29) => new Date(2026, 11, day, hour, minute).getTime()
const offered = (now: number) => untilChoices(now).map(({ name, note }) => `${name} ${note}`.trim())

describe('how long something is paused', () => {
  it('says each time as the clock on the wall will', () => {
    expect(offered(at(14, 55))).toEqual([
      'For 1 hour Until 3:55 PM', 'Until this evening 6:00 PM', 'Until tomorrow morning 9:00 AM', 'Until a specific time', 'Until I resume new work',
    ])
    expect(untilChoices(at(14, 55)).map((one) => one.at)).toEqual([at(15, 55), at(18), at(9, 0, 30), undefined, null])
  })

  it('offers no evening that is over', () => {
    expect(offered(at(18))).not.toContain('Until this evening 6:00 PM')
    expect(offered(at(17, 59))).toContain('Until this evening 6:00 PM')
  })

  it('goes from the nearest to the furthest, also at night', () => {
    for (const hour of [0, 1, 4, 5, 12, 17, 20]) {
      const times = untilChoices(at(hour, 30)).flatMap(({ id, at: until }) => (id !== 'hour' && until ? [until] : []))
      expect(times, String(hour)).toEqual(times.toSorted((a, b) => a - b))
    }
  })

  it('means the morning that comes next, also at night', () => {
    const [morning] = untilChoices(at(1, 30)).filter(({ id }) => id === 'morning')
    expect(morning).toMatchObject({ name: 'Until this morning', at: at(9) })
  })

  it('goes on to the right hour when the clocks change', () => {
    // Where they do, whatever this computer's own time is.
    vi.stubEnv('TZ', 'America/New_York')
    expect(new Date(2027, 2, 14, 9).getTime() - new Date(2027, 2, 13, 9).getTime()).toBe(23 * 60 * 60_000)
    const before = new Date(2027, 2, 13, 20).getTime()
    expect(untilChoices(before).find(({ id }) => id === 'morning')?.at).toBe(new Date(2027, 2, 14, 9).getTime())
  })

  it('says the end so that it fits behind “until”', () => {
    expect([untilSaid(at(18), at(14)), untilSaid(at(9, 0, 30), at(14)), untilSaid(at(9, 0, 31), at(14)), untilSaid(null, at(14))]).toEqual([
      '6:00 PM', 'tomorrow at 9:00 AM', 'Thursday at 9:00 AM', 'you resume new work',
    ])
  })
})

describe('a time that somebody types', () => {
  it.each([['6:30 PM', 1110], ['6pm', 1080], ['6 p.m.', 1080], ['18:30', 1110], ['12 am', 0], ['12:15 pm', 735], ['noon', 720], [' Midnight ', 0], ['0:05', 5]])('%s', (text, minutes) => {
    expect(typedTimes(text)).toEqual([minutes])
  })
  it.each(['', '6', '25:00', '13 pm', '0 am', '6:60', 'later', '6:3'])('“%s” is none', (text) => {
    expect(typedTimes(text)).toEqual([])
  })
  it.each([['2:00', 120, 840], ['12:00', 0, 720], ['12:59', 59, 779], ['1.30', 90, 810], ['09:15', 555, 1275]])('“%s” can be both halves of the day', (text, morning, evening) => {
    expect(typedTimes(text)).toEqual([morning, evening])
  })
  it('is no mistake while somebody is in the middle of it', () => {
    expect(['6', '18', '6:', '6:3', 'no', 'mid'].map(beginsTime)).toEqual(Array(6).fill(true))
    expect(['', '6 pm', '18:30', 'six', '6:99', '123', 'later'].map(beginsTime)).toEqual(Array(7).fill(false))
  })
  it('stands on its day', () => {
    expect(atTyped('2026-12-30', '9 am')).toEqual([at(9, 0, 30)])
    expect(atTyped('2026-12-30', '9')).toEqual([])
  })
})

describe('a time of one’s own', () => {
  const read = (text: string, side: 'ahead' | 'behind', day = 29) => readOwnTime({ day: `2026-12-${String(day)}`, text }, side, at(14, 55))
  it('is asked about where both halves of the day are possible, with the words of a time that isn’t whole', () => {
    expect(read('2:00', 'behind')).toEqual({ asks: true })
    expect(read('2:00', 'behind')).toEqual(read('6', 'behind'))
    expect(read('4:00', 'ahead', 30)).toEqual({ asks: true })
    expect(read('', 'ahead')).toEqual({ asks: false })
  })
  it('is what it can only be', () => {
    expect(read('4:00', 'ahead')).toEqual({ at: at(16) })
    expect(read('4:00', 'behind')).toEqual({ at: at(4) })
    expect(read('2:00 pm', 'behind')).toEqual({ at: at(14) })
    expect(read('14:00', 'behind')).toEqual({ at: at(14) })
    expect(read('0:30', 'behind')).toEqual({ at: at(0, 30) })
  })
  it('says what is wrong', () => {
    expect(read('2:00', 'ahead')).toEqual({ wrong: 'That is over already. Choose a later time.' })
    expect(read('5 pm', 'behind')).toEqual({ wrong: 'That is still to come. Choose an earlier time.' })
    expect(read('later', 'behind')).toEqual({ wrong: 'Enter a valid time. Try “6:30 PM” or “18:30”.' })
  })
})

it('says the day of a time that somebody chose as it is seen from now', () => {
  expect(sinceSaid(at(10, 20, 20), at(14, 55))).toBe('December 20, 10:20 AM')
  expect(sinceSaid(at(10, 20), at(14, 55))).toBe('Today, 10:20 AM')
  // An hour later it is the next day already.
  expect(sinceSaid(at(23, 20), at(23, 50))).toBe('Today, 11:20 PM')
})

it('since when: by the clock, with the words for it beside', () => {
  expect(sinceChoices(at(14, 55)).map(({ name, note }) => `${name}: ${note}`)).toEqual([
    'Today, 1:55 PM: An hour ago', 'Today, 11:55 AM: 3 hours ago', 'Today, 9:00 AM: Since this morning', 'Today, 12:00 AM: All of today', 'Yesterday, 12:00 AM: Yesterday and today',
  ])
})
