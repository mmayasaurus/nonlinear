import { describe, expect, test } from 'vitest'
import { inGroups } from './groups.ts'

const HOUR = 60 * 60_000
const DAY = 24 * HOUR
const now = Date.UTC(2026, 11, 26, 19, 30)
const made = (ago: number) => ({ at: now - ago, dir: `backups/${String(ago)}`, bytes: 1 })

describe('the backups in groups', () => {
  test('go by how old they are, the newest first, whatever order they come in', () => {
    const groups = inGroups([made(60 * DAY), made(3 * DAY), made(HOUR), made(47 * HOUR), made(20 * DAY)], now)
    expect(groups.map(({ often, snapshots }) => [often, snapshots.map(({ at }) => now - at)])).toEqual([
      ['hour', [HOUR, 47 * HOUR]],
      ['day', [3 * DAY, 20 * DAY]],
      ['month', [60 * DAY]],
    ])
  })

  test('lose none, also not one that is later than now', () => {
    expect(inGroups([made(-DAY), made(HOUR)], now)[0]?.snapshots.map(({ at }) => now - at)).toEqual([-DAY, HOUR])
  })

  test('have no empty group', () => {
    expect(inGroups([], now)).toEqual([])
    expect(inGroups([made(90 * DAY)], now).map(({ often }) => often)).toEqual(['month'])
  })
})
