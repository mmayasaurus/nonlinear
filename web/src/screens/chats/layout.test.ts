import { expect, test } from 'vitest'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import {
  asTab, beside, bringUp, closeTab, directly, dockAgain, empty, fillPage, floatAt, GAP, inTabs, intoWindow, leaves, LEAST, mended, moveFloat, nextOf,
  putAt, putAway, readPage, saves, setLine, targetsFor, whereItStands, type Page, type Room, type View,
} from './layout.ts'

const BIG: Room = { width: 1194, height: 830 }
const SMALL: Room = { width: 728, height: 572 }
const all = (most: number) => new Set(Array.from({ length: most }, (_, i) => i + 1))
const names = (chat: number) => `Chat ${String(chat)}`
/** Does all of it, one after the other. */
const after = (...does: ((page: Page) => Page)[]) => does.reduce((page, one) => one(page), empty)
const see = (page: Page, room = BIG, now: number | null = null): View => mended(saves(page), undefined, room, now)
/** 1 at the left, 2 above 3 at the right. */
const three = after(bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'below', of: [2] }))
const six = after(
  bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'right', of: [2] }),
  beside(4, { side: 'below', of: [1] }), beside(5, { side: 'below', of: [2] }), beside(6, { side: 'below', of: [3] }),
)

/** Numbers that look like chance, and are the same each time. */
function chance(seed: number) {
  let at = seed
  const next = () => {
    at = (at * 1_103_515_245 + 12_345) % 2_147_483_648
    return at / 2_147_483_648
  }
  return { next, up: (to: number) => Math.floor(next() * to), of: <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T }
}

/** What has to be so in every window, whatever was saved. */
function expectShown(view: View, room: Room, chats?: ReadonlySet<number>) {
  const { page, rects } = view
  const shown = [...rects.keys()]
  const floats = page.floats.map(({ chat }) => chat)
  expect(new Set(page.tabs).size).toBe(page.tabs.length)
  if (chats) for (const chat of page.tabs) expect(chats.has(chat)).toBe(true)
  // Each one has a tab, so it can be reached, and stands in one place at most.
  for (const chat of shown) expect(page.tabs).toContain(chat)
  for (const chat of page.windows) expect(shown).not.toContain(chat)
  const docked = shown.filter((chat) => !floats.includes(chat)).map((chat) => rects.get(chat) ?? { left: 0, top: 0, width: 0, height: 0 })
  docked.forEach((one, i) => {
    expect(one.width).toBeGreaterThanOrEqual(Math.min(LEAST.width, room.width) - 0.5)
    expect(one.height).toBeGreaterThanOrEqual(Math.min(LEAST.height, room.height) - 0.5)
    for (const other of docked.slice(i + 1)) {
      const isApart = one.left + one.width <= other.left + 0.5 || other.left + other.width <= one.left + 0.5 || one.top + one.height <= other.top + 0.5 || other.top + other.height <= one.top + 0.5
      expect(isApart, 'one chat is under another').toBe(true)
    }
  })
  for (const { left, top, width, height } of rects.values()) {
    expect(left).toBeGreaterThanOrEqual(-0.5)
    expect(top).toBeGreaterThanOrEqual(-0.5)
    expect(left + width).toBeLessThanOrEqual(room.width + 0.5)
    expect(top + height).toBeLessThanOrEqual(room.height + 0.5)
  }
  // Only the very last one can be put away without another one coming up.
  if (page.tabs.filter((chat) => !page.windows.includes(chat)).length > 1) expect(shown.length, 'something shows').toBeGreaterThan(0)
}

test('chats stand beside and below each other', () => {
  const { rects, lines } = see(three)
  expect([...rects.keys()]).toEqual([1, 2, 3])
  const [one, two, last] = [1, 2, 3].map((chat) => rects.get(chat))
  expect(one).toMatchObject({ left: 0, top: 0, height: 830 })
  expect(two?.left).toBe(last?.left)
  expect(two?.left).toBeCloseTo((one?.width ?? 0) + GAP)
  expect((two?.height ?? 0) + (last?.height ?? 0) + GAP).toBeCloseTo(830)
  expect(lines.map(({ along, before, after: behind }) => [along, before, behind])).toEqual([['across', [1], [2, 3]], ['down', [2], [3]]])
})

test('every chat that is left can be reached, and none is under another', () => {
  const luck = chance(7)
  for (let round = 0; round < 400; round++) {
    const most = 1 + luck.up(9)
    let page = empty
    for (let step = 0; step < 14; step++) {
      const chat = 1 + luck.up(most)
      const others = Array.from({ length: 1 + luck.up(3) }, () => 1 + luck.up(most)).filter((one) => one !== chat)
      const target = { side: luck.of(['left', 'right', 'above', 'below', 'instead'] as const), of: others }
      page = luck.of([
        bringUp(chat, 1 + luck.up(most)), asTab(chat), putAway(chat), closeTab(chat), putAt(chat, target), beside(chat, target), intoWindow(chat), dockAgain(chat), fillPage(chat),
        floatAt(chat, { left: luck.up(3000) - 500, top: luck.up(3000) - 500, width: luck.up(2500), height: luck.up(2500) }),
        setLine([chat], others, luck.next()),
      ])(page)
    }
    // What was made here can be read again as it was. A chat that stood twice would be mended there.
    expect(readPage(saves(page)).isBroken, JSON.stringify(saves(page))).toBe(false)
    const chats = new Set([...all(most)].filter(() => luck.next() > 0.3))
    for (const room of [BIG, SMALL, { width: 340, height: 310 }, { width: 200 + luck.up(2000), height: 200 + luck.up(1500) }]) {
      expectShown(mended(saves(page), chats, room, luck.next() > 0.5 ? 1 + luck.up(most) : null), room, chats)
    }
  }
})

test('a page that nobody can read gives an empty one, and says that it is broken', () => {
  const all: JsonValue[] = ['', 'x', 4, true, [], {}, { v: 2 }, { v: 1, tabs: 'all' }, { v: 1, tabs: [1, 'two'] }]
  for (const bad of all) {
    expect(readPage(bad).isBroken, JSON.stringify(bad)).toBe(true)
    expectShown(mended(bad, undefined, BIG, null), BIG)
  }
  for (const none of [undefined, null]) expect(readPage(none)).toEqual({ page: empty, isBroken: false })
  expect(readPage(saves(six))).toEqual({ page: six, isBroken: false })
})

test('of a page that is broken in one place, everything else is there', () => {
  const deep = JSON.parse(JSON.stringify(saves(three))) as { places: { parts: { is: unknown }[] } }
  const second = deep.places.parts[1]
  if (second) second.is = { along: 'sideways' }
  const { page, isBroken } = readPage(deep as never)
  expect(isBroken).toBe(true)
  expect(page.tabs).toEqual([1, 2, 3])
  expect(leaves(page.places)).toEqual([1])
  const wide = JSON.parse(JSON.stringify(saves(three))) as { places: { parts: { share: number }[] } }
  const [first] = wide.places.parts
  if (first) first.share = 7
  expect(readPage(wide).isBroken).toBe(true)
  expect(leaves(readPage(wide).page.places)).toEqual([1, 2, 3])
  // The same chat twice: it stands where it was first.
  const twice = readPage({ v: 1, tabs: [1, 2], places: { along: 'across', parts: [{ is: 1, share: 0.5 }, { is: 1, share: 0.5 }] }, floats: [{ chat: 1, left: 0, top: 0, width: 400, height: 400 }], windows: [1], fills: 9, now: 7, last: [] })
  expect(leaves(twice.page.places)).toEqual([1])
  expect(twice.page).toMatchObject({ floats: [], windows: [], fills: null, now: null })
})

test('a page that is nested without an end holds nothing up', () => {
  let node: unknown = 1
  for (let i = 0; i < 20_000; i++) node = { along: i % 2 ? 'across' : 'down', parts: [{ is: node, share: 1 }] }
  const { page, isBroken } = readPage({ v: 1, tabs: [1], places: node as never, floats: [], windows: [], fills: null, now: null, last: [] })
  expect(isBroken).toBe(true)
  expect(page.tabs).toEqual([1])
})

test('six stand at 1440 by 900; at 960 by 640 two stand beside each other and the rest are tabs', () => {
  expect(see(six).rects.size).toBe(6)
  const small = see(six, SMALL)
  expect(small.rects.size).toBe(2)
  expect(inTabs(small)).toEqual([2, 3, 4, 5, 6].filter((chat) => !small.rects.has(chat)))
  const [one, other] = [...small.rects.values()]
  expect(one?.top).toBe(other?.top)
  // Nothing of that is saved, and the one that the keyboard writes in is always there.
  expect(see(six, SMALL, 6).rects.has(6)).toBe(true)
  expect(see(six).rects.size).toBe(6)
})

test('one more beside all of them gets as much room as each of the others', () => {
  const [one, two, last] = [1, 2, 3].map((chat) => see(putAt(3, { side: 'right', of: [1, 2] })(after(bringUp(1, null), beside(2, { side: 'right', of: [1] })))).rects.get(chat)?.width ?? 0)
  expect(one).toBeCloseTo(two ?? 0)
  expect(last).toBeCloseTo(two ?? 0)
  // Beside a column it is one of two.
  const column = after(bringUp(1, null), beside(2, { side: 'below', of: [1] }))
  expect(see(putAt(3, { side: 'right', of: [1, 2] })(column)).lines.find(({ along }) => along === 'across')?.at).toBeCloseTo(0.5)
})

test('no chat is narrower than 320 pixels', () => {
  const wide = setLine([1], [2, 3], 0.01)(three)
  expect(see(wide).rects.get(1)?.width).toBe(320)
  expect(see(setLine([1], [2, 3], 0.99)(three)).rects.get(2)?.width).toBe(320)
})

test('a line moves only what is at its two sides', () => {
  const before = see(six).rects
  const moved = see(setLine([1, 4], [2, 5], 0.6)(six)).rects
  expect(moved.get(3)).toEqual(before.get(3))
  const [one = 0, two = 0] = [moved.get(1)?.width, moved.get(2)?.width]
  expect(one / (one + two)).toBeCloseTo(0.6)
  // It says itself how far it can go, so that the third one never has to give anything.
  const line = see(six).lines.find(({ after: behind }) => behind.includes(2))
  const far = see(setLine([1, 4], [2, 5], line?.most ?? 0)(six)).rects
  expect(far.get(2)?.width).toBeCloseTo(320, 0)
  expect(far.get(3)?.width).toBeCloseTo(before.get(3)?.width ?? 0, 0)
})

test('a press on a tab brings its chat up in the place that was used last', () => {
  const page = after(() => three, asTab(4), bringUp(4, 2))
  expect(leaves(page.places)).toEqual([1, 4, 3])
  expect(inTabs(see(page))).toEqual([2])
  // One that is on the page already stays where it is.
  expect(leaves(bringUp(3, 1)(three).places)).toEqual([1, 2, 3])
  expect(bringUp(3, 1)(three).now).toBe(3)
})

test('the cross at a chat puts it away, and the cross at a tab closes it', () => {
  expect(putAway(2)(three)).toMatchObject({ tabs: [1, 2, 3] })
  expect(leaves(putAway(2)(three).places)).toEqual([1, 3])
  expect(closeTab(2)(three)).toMatchObject({ tabs: [1, 3] })
  // The last one on the page: the next tab comes up. If there is none, nothing does.
  const one = after(bringUp(1, null), asTab(2))
  expect(leaves(putAway(1)(one).places)).toEqual([2])
  expect(putAway(1)(after(bringUp(1, null)))).toMatchObject({ tabs: [1], places: null })
  expect(leaves(closeTab(1)(one).places)).toEqual([2])
  expect(closeTab(1)(after(bringUp(1, null)))).toMatchObject({ tabs: [], places: null })
})

test('a chat goes to each side of another one, and into its place', () => {
  const two = after(bringUp(1, null), beside(2, { side: 'right', of: [1] }), asTab(3))
  const at = (side: 'left' | 'right' | 'above' | 'below' | 'instead') => see(putAt(3, { side, of: [2] })(two))
  expect([...at('left').rects.keys()]).toEqual([1, 3, 2])
  expect([...at('right').rects.keys()]).toEqual([1, 2, 3])
  for (const [side, first, second] of [['above', 3, 2], ['below', 2, 3]] as const) {
    const { rects } = at(side)
    expect(rects.get(first)?.left).toBe(rects.get(second)?.left)
    expect(rects.get(first)?.top).toBeLessThan(rects.get(second)?.top ?? 0)
  }
  expect([...at('instead').rects.keys()]).toEqual([1, 3])
  expect(inTabs(at('instead'))).toEqual([2])
})

test('the keys move a chat to the right, left, up and down', () => {
  const go = (page: Page, chat: number, ...ways: ('left' | 'right' | 'above' | 'below')[]) =>
    ways.reduce((now, way) => {
      const target = directly(see(now), chat, way)
      expect(target, `${String(chat)} ${way}`).toBeDefined()
      return target ? putAt(chat, target)(now) : now
    }, page)
  const row = after(bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'right', of: [2] }))
  expect(leaves(go(row, 1, 'right').places)).toEqual([2, 1, 3])
  expect(leaves(go(row, 1, 'right', 'right').places)).toEqual([2, 3, 1])
  expect(directly(see(row), 1, 'left')).toBeUndefined()
  // Out of a row: over all of it. Out of a column: beside all of it.
  expect(see(go(row, 2, 'above')).rects.get(2)).toMatchObject({ left: 0, top: 0, width: BIG.width })
  expect(see(go(three, 3, 'right')).rects.get(3)).toMatchObject({ top: 0, height: BIG.height })
  expect(directly(see(after(bringUp(1, null))), 1, 'right')).toBeUndefined()
  // At the end of a row that is only a part of the page: beside all of the page.
  const below = beside(3, { side: 'below', of: [1, 2] })(after(bringUp(1, null), beside(2, { side: 'right', of: [1] })))
  expect(see(go(below, 2, 'right')).rects.get(2)).toMatchObject({ top: 0, height: BIG.height })
})

test('every place that the pointer can reach has a line for the keyboard, and says itself in words', () => {
  const words = targetsFor(see(after(() => three, asTab(4))), 4, BIG).map((one) => whereItStands(one, names))
  expect(words).toContain('Below Chat 3')
  expect(words).toContain('In the place of Chat 1')
  expect(words).toHaveLength(15)
  // In a small window most of them have no room, and that is said and not done.
  const small = targetsFor(see(three, SMALL), 2, SMALL)
  expect(small.filter(({ fits }) => !fits).length).toBeGreaterThan(0)
  for (const { fits, ...target } of small) {
    const { page } = see(putAt(2, target)(see(three, SMALL).page), SMALL, 2)
    if (fits) expect(leaves(page.places)).toContain(2)
  }
})

test('one floats, and goes back beside the others', () => {
  const page = floatAt(2, { left: 5000, top: -40, width: 510, height: 480 })(three)
  const view = see(page)
  expect(leaves(view.page.places)).toEqual([1, 3])
  expect(view.rects.get(2)).toEqual({ left: BIG.width - 510, top: 0, width: 510, height: 480 })
  expect(leaves(dockAgain(2)(page).places)).toEqual([1, 3, 2])
  // The last one that stands below can't float: there would be nothing to float over.
  expect(floatAt(1, { left: 0, top: 0, width: 400, height: 400 })(after(bringUp(1, null)))).toMatchObject({ places: 1, floats: [] })
  // By the keys it goes on in steps, and stays in sight.
  expect(see(moveFloat(2, { left: -9000 }, BIG)(page)).rects.get(2)).toMatchObject({ left: 0 })
  expect(see(moveFloat(2, { width: -9000 }, BIG)(page)).rects.get(2)).toMatchObject({ width: 320 })
})

test('one fills the page, and the others come back', () => {
  const page = fillPage(2)(three)
  expect([...see(page).rects.keys()]).toEqual([2])
  expect(inTabs(see(page))).toEqual([1, 3])
  expect(see(dockAgain(2)(page)).rects.size).toBe(3)
  // Another tab that is pressed fills it then.
  expect([...see(bringUp(3, 2)(page)).rects.keys()]).toEqual([3])
  expect(see(dockAgain(3)(bringUp(3, 2)(page))).rects.size).toBe(3)
})

test('one with a window of its own stands there only', () => {
  const page = intoWindow(2)(three)
  expect(page).toMatchObject({ tabs: [1, 2, 3], windows: [2] })
  expect(see(page).rects.has(2)).toBe(false)
  expect(see(page).page.windows).toEqual([2])
  const back = bringUp(2, 1)(page)
  expect(back.windows).toEqual([])
  expect(leaves(back.places)).toEqual([2, 3])
})

test('the next chat is the next one as one reads, and after the last one the first', () => {
  const view = see(floatAt(1, { left: 0, top: 0, width: 400, height: 400 })(three))
  expect([nextOf(view, 2, 1), nextOf(view, 3, 1), nextOf(view, 1, 1), nextOf(view, 2, -1)]).toEqual([3, 1, 2, 1])
  expect(nextOf(see(after(bringUp(1, null))), 1, 1)).toBeUndefined()
})

test('a page never gets too big to be kept', () => {
  let page = three
  for (let chat = 10; chat < 3_000; chat++) page = asTab(9_007_199_254_740_991 - chat)(page)
  expect(JSON.stringify(saves(page)).length).toBeLessThan(200_000)
  expect(page.tabs.length).toBeLessThanOrEqual(500)
  // Those on the page stay.
  expect(page.tabs).toEqual(expect.arrayContaining([1, 2, 3]))
})
