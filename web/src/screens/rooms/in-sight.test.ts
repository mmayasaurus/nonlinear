import { expect, test } from 'vitest'
import { MOST, partOf, wroteSince } from './in-sight.ts'
import type { Line, SaidView } from './made-of.ts'

const said = (id: number, more: Partial<SaidView> = {}): Line => ({
  said: { id: { message: id }, by: 'agent-a', at: id, text: '', outside: false, answers: null, names: [], files: [], became: [], settled: null, opened_again: null, ...more },
})
const many = (from: number, count: number) => Array.from({ length: count }, (_, i) => said(from + i))

test('of very many messages the newest are drawn, or those from one on', () => {
  expect(partOf(many(1, 50), null)).toEqual({ at: 0, hasLater: false })
  expect(partOf(many(1, MOST), null)).toEqual({ at: 0, hasLater: false })
  const all = many(1, 1000)
  expect(partOf(all, null)).toEqual({ at: 1000 - MOST, hasLater: false })
  // With each message more the beginning stays, until there are too many again.
  expect([1001, 1002, 1100, 1101].map((count) => partOf(many(1, count), null).at)).toEqual([800, 800, 800, 900])
  expect(partOf(all, 'm201')).toEqual({ at: 200, hasLater: true })
  expect(partOf(all, `m${String(1001 - MOST)}`)).toEqual({ at: 1000 - MOST, hasLater: false })
  // Never fewer than there could be, and one that is gone leads to the top.
  expect(partOf(all, 'm990').at).toBe(1000 - MOST)
  expect(partOf(all, 'm5000')).toEqual({ at: 0, hasLater: true })
})

test('only what the owner writes now leads to the end, and nothing older that comes in above', () => {
  const [own, outside] = [{ by: 'owner' }, { by: 'owner', outside: true }]
  const now = many(10, 3)
  expect(wroteSince(now, [...now, said(13, own)])).toBe(true)
  expect(wroteSince(now, [...now, said(13, own), said(14)])).toBe(true)
  expect(wroteSince(now, [...now, said(13)])).toBe(false)
  expect(wroteSince(now, [...now, said(13, outside)])).toBe(false)
  expect(wroteSince(now, [said(1, own), ...now])).toBe(false)
  expect(wroteSince([], now)).toBe(false)
  // The last one was put in the trash: what the owner wrote long ago isn't new.
  const long = [said(1, own), ...now]
  expect(wroteSince(long, long.slice(0, -1))).toBe(false)
  expect(wroteSince(long, [...long.slice(0, -1), said(13, own)])).toBe(true)
  expect(wroteSince(now, [said(20, own)])).toBe(false)
})
