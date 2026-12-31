import { expect, test } from 'vitest'
import { MOST, nearestPlace, partOf, placeOf, seenUpTo, unreadFrom, wroteSince } from './in-sight.ts'
import type { Line, SaidView } from './made-of.ts'
import { isSettled, saidKey, talksOf } from './words.ts'

const said = (id: number, more: Partial<SaidView> = {}): Line => ({
  said: { id: { message: id }, by: 'agent-a', at: id, text: '', outside: false, answers: null, names: [], files: [], became: [], settled: null, opened_again: null, ...more },
})
const asks = (id: number, at = id): Line => ({
  asks: { id, issue: 'TST-1', crew: 'agent-a', question: 'Which?', choices: [], pick: null, reason: null, meanwhile: null, asked_at: at, answer: null, answered_at: null, reported_by: null, reopened_at: null, closed_itself: false },
})
const handoff = (at: number, by = 'agent-a'): Line => ({
  handoff: { tried: '', works: '', next: '', branch: null, reason: null, automatic: false, at, by, last_heard: null },
})
const many = (from: number, count: number) => Array.from({ length: count }, (_, i) => said(from + i))

test('of very many messages the newest are drawn, or those from one on', () => {
  expect(partOf(many(1, 50), null)).toEqual({ at: 0, hasLater: false })
  expect(partOf(many(1, MOST), null)).toEqual({ at: 0, hasLater: false })
  const all = many(1, 1000)
  expect(partOf(all, null)).toEqual({ at: 1000 - MOST, hasLater: false })
  // With each message more the beginning stays, until there are too many again.
  expect([1001, 1002, 1100, 1101].map((count) => partOf(many(1, count), null).at)).toEqual([800, 800, 800, 900])
  expect(partOf(all, { key: 'm201', at: 201 })).toEqual({ at: 200, hasLater: true })
  expect(partOf(all, { key: `m${String(1001 - MOST)}`, at: 1001 - MOST })).toEqual({ at: 1000 - MOST, hasLater: false })
  // Never fewer than there could be.
  expect(partOf(all, { key: 'm990', at: 990 }).at).toBe(1000 - MOST)
  // 'top' stays at the very beginning so newly loaded earlier lines show.
  expect(partOf(all, 'top')).toEqual({ at: 0, hasLater: true })
})

test('questions and handoffs hold the place just like messages', () => {
  // One message followed by 400 questions: pinning and paging step through questions without resetting.
  const stretch: Line[] = [said(1), ...Array.from({ length: 400 }, (_, i) => asks(i + 1, i + 2))]
  expect(partOf(stretch, null)).toEqual({ at: 200, hasLater: false })
  const pinned200 = placeOf(stretch[200] as Line)
  expect(partOf(stretch, pinned200)).toEqual({ at: 200, hasLater: false })
  const step100 = placeOf(stretch[100] as Line)
  expect(partOf(stretch, step100)).toEqual({ at: 100, hasLater: true })
  expect(partOf(stretch, placeOf(stretch[0] as Line))).toEqual({ at: 0, hasLater: true })
  // A leading handoff or question isn't dropped when pinned.
  const withHandoff: Line[] = [...many(1, 200), handoff(201), ...many(202, 400)]
  expect(partOf(withHandoff, placeOf(withHandoff[200] as Line))).toEqual({ at: 200, hasLater: true })
})

test('when the line that held the place is gone, stay at the nearest surviving line', () => {
  const all = many(1, 1000)
  const without201 = [...all.slice(0, 200), ...all.slice(201)]
  // Removing m201 keeps the window right at index 200 (m202), never jumping to 0.
  expect(partOf(without201, { key: 'm201', at: 201 })).toEqual({ at: 200, hasLater: true })
  // A vanished line newer than everything left stays at the newest window, not index 0.
  expect(partOf(all, { key: 'm5000', at: 5000 })).toEqual({ at: 1000 - MOST, hasLater: false })
  // A vanished line older than everything left stays at index 0.
  expect(partOf(many(100, 500), { key: 'm10', at: 10 })).toEqual({ at: 0, hasLater: true })
  // When many lines share the same timestamp, nearestPlace re-anchors to the adjacent survivor.
  const sameTime = Array.from({ length: 700 }, (_, i) => said(i + 1, { at: 1000 }))
  const without300 = [...sameTime.slice(0, 299), ...sameTime.slice(300)]
  const anchored = nearestPlace(sameTime, without300, placeOf(sameTime[299] as Line))
  expect(anchored).toEqual({ key: 'm301', at: 1000 })
  expect(partOf(without300, anchored)).toEqual({ at: 299, hasLater: true })
})

test('an answer moved above the viewport is not marked seen until it is displayed', () => {
  const base = many(1, 10)
  const reply = said(11, { answers: { message: 1 } })
  const withReply = [...base, reply]
  const shown = talksOf(withReply)
  // User is looking at the bottom (m8..m10 visible); m1 and its new answer m11 are above the viewport.
  const atBottom = new Set(['m8', 'm9', 'm10'])
  const bottomVisible = (key: string) => atBottom.has(key)
  // On a live page the cursor can't pass an earlier unread post or a reply above the viewport.
  expect(seenUpTo(withReply, shown, null, bottomVisible, unreadFrom(withReply, 'm7'))).toBeNull()
  const more = [...withReply, said(12)]
  expect(seenUpTo(more, talksOf(more), null, (key) => key !== 'm11', unreadFrom(more, 'm8'))?.id).toEqual({ message: 10 })
  // Fresh open at the bottom marks up to m10, not m11.
  const first = seenUpTo(withReply, shown, null, bottomVisible)
  expect(first && saidKey(first.id)).toBe('m10')
  // Already at m10 when m11 arrives above the viewport: m11 is still not marked seen.
  expect(seenUpTo(withReply, shown, { key: 'm10', at: 10 }, bottomVisible)).toBeNull()
  // Once the user scrolls up and m11 enters the viewport, m11 is marked seen.
  const atTop = new Set(['m1', 'm11', 'm2'])
  const afterScroll = seenUpTo(withReply, shown, { key: 'm10', at: 10 }, (key) => atTop.has(key))
  expect(afterScroll && saidKey(afterScroll.id)).toBe('m11')
  // Scrolling back down does not move seen backwards or re-report.
  expect(seenUpTo(withReply, shown, { key: 'm11', at: 11 }, bottomVisible)).toBeNull()
  // The Mac's clock went back. The newest number can stand above the last line by time.
  const earlier = [said(12, { at: 9 }), said(11)]
  expect(seenUpTo(earlier, talksOf(earlier), { key: 'm11', at: 11 }, () => true, unreadFrom(earlier, 'm12'))?.id).toEqual({ message: 12 })
  const drawn = [said(10), said(12)]
  const all = [said(11, { at: 1 }), ...drawn]
  expect(seenUpTo(drawn, talksOf(drawn), null, () => true, unreadFrom(all, 'm10'))?.id).toEqual({ message: 10 })
  // Hidden settled talks are not marked seen; a folded visible settled talk counts its answers.
  const settledLines = [said(1, { settled: ['owner', 2] }), said(2, { answers: { message: 1 } })]
  const allShown = talksOf(settledLines)
  const hiddenSettled = allShown.filter((one) => !isSettled(one))
  expect(seenUpTo(settledLines, hiddenSettled, null, () => true)).toBeNull()
  expect(seenUpTo(settledLines, allShown, null, (key, folded) => key === 'm1' || folded === 'm1')?.id).toEqual({ message: 2 })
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
  // After a room with only a question, a new message from the owner still leads to the end.
  expect(wroteSince([asks(1)], [asks(1), said(2, own)])).toBe(true)
  // The last one was put in the trash: what the owner wrote long ago isn't new.
  const long = [said(1, own), ...now]
  expect(wroteSince(long, long.slice(0, -1))).toBe(false)
  expect(wroteSince(long, [...long.slice(0, -1), said(13, own)])).toBe(true)
  expect(wroteSince(now, [said(20, own)])).toBe(false)
})
