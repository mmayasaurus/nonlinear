import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { dayAt } from '../../parts/days.ts'
import { backupAt, inGroups, KEPT, sharingADay } from './groups.ts'

/** Half past seven in the evening of December 26, here. */
const now = new Date(2026, 11, 26, 19, 30).getTime()
/** One that was made so many days ago, at this hour of the day. */
const made = (daysAgo: number, hour = 11) => {
  const at = new Date(2026, 11, 26 - daysAgo, hour, 20).getTime()
  return { at, dir: `backups/${String(at)}`, bytes: 1 }
}
const shape = (snapshots: readonly { at: number }[]) =>
  inGroups(snapshots.map(({ at }) => ({ at, dir: `backups/${String(at)}`, bytes: 1 })), now).map(
    ({ often, snapshots: its }) => [often, its.length] as const,
  )

/** What the core keeps: the newest of each of the 24 newest hours that have a backup, however
    old those are. Of what is older, one for each of 30 days, and of what is older than those,
    one for each month: here the day before the last daily one, and the ends of two months. */
const kept = (hoursOfADay: readonly number[]) => {
  const daysOfHours = Math.ceil(24 / hoursOfADay.length)
  const hourly = Array.from({ length: daysOfHours }, (_, day) => hoursOfADay.map((hour) => made(day, hour))).flat().slice(0, 24)
  const daily = Array.from({ length: 30 }, (_, i) => made(daysOfHours + i))
  const monthly = [made(daysOfHours + 30), made(56), made(87)]
  return [...hourly, ...daily, ...monthly]
}

describe('the backups in groups', () => {
  test('go by how many hours and days have one, as the core keeps them, not by how old they are', () => {
    // A Mac that is on from 9 to 12 has its 24 hours in eight days.
    expect(shape(kept([9, 10, 11]))).toEqual([['hour', 24], ['day', 30], ['month', 3]])
    // One that is on for eight hours on end.
    expect(shape(kept([9, 10, 11, 12, 13, 14, 15, 16]))).toEqual([['hour', 24], ['day', 30], ['month', 3]])
    // One that is on for an hour a day has its 24 hours in 24 days.
    expect(shape(kept([11]))).toEqual([['hour', 24], ['day', 30], ['month', 3]])
  })

  test('keep two of one day together, and everything of the last two days by the hour', () => {
    // A second one of a day that is kept by the day, as after a copy by hand.
    expect(shape([...kept([9, 10, 11]), made(20, 9)])).toEqual([['hour', 24], ['day', 31], ['month', 3]])
    // Whatever is younger than two days stays, however much there is of it.
    const young = Array.from({ length: 40 }, (_, i) => ({ at: now - i * 60 * 60_000 - 1 }))
    expect(shape([...young, { at: made(5).at }])).toEqual([['hour', 40], ['day', 1]])
  })

  test('count as the core does', () => {
    const core = readFileSync(join(import.meta.dirname, '../../../../crates/core/src/backup_keep.rs'), 'utf8')
    expect(core).toContain(`(${String(KEPT.hours)}, |at| Some(at.div_euclid(HOUR))),`)
    expect(core).toContain(`(${String(KEPT.days)}, |at| Some(at.div_euclid(DAY))),`)
  })

  test('are the newest first, whatever order they come in, and lose none', () => {
    const all = kept([9, 10, 11])
    const groups = inGroups([...all].reverse(), now)
    const times = groups.flatMap(({ snapshots }) => snapshots.map(({ at }) => at))
    expect(times).toEqual(all.map(({ at }) => at).sort((a, b) => b - a))
  })

  test('have the first backup of all under "Every hour", and one that is later than now first', () => {
    expect(shape([made(0, 19)])).toEqual([['hour', 1]])
    const later = inGroups([made(0, 19), made(-1), made(40)], now)
    expect(later.map(({ often, snapshots }) => [often, snapshots.map(({ at }) => dayAt(at))])).toEqual([
      ['hour', ['2026-12-27', '2026-12-26', '2026-11-16']],
    ])
  })

  test('have no empty group', () => {
    expect(inGroups([], now)).toEqual([])
    expect(shape([made(90)])).toEqual([['hour', 1]])
  })
})

test('the restore question never guesses which backup from the same second was previewed', () => {
  const one = made(1)
  const other = { ...one, dir: one.dir + '-2' }
  const asked = String(one.at)
  expect(backupAt([other, one], asked)).toBe('several')
  expect(backupAt([made(0), one], asked)).toBe(one)
})

test('which backups share their day with another one is known, so that those get their time', () => {
  const [first, second, alone] = [made(3, 9), made(3, 17), made(4)]
  expect(sharingADay([first, second, alone])).toEqual(new Set([first.dir, second.dir]))
  expect(sharingADay([alone])).toEqual(new Set())
})
