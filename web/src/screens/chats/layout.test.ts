import { expect, test } from 'vitest'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import {
  asTab, beside, bringUp, closeTab, directly, dockAgain, empty, fillPage, floatAt, GAP, inTabs, intoWindow, leaves, LEAST, mended, moveFloat, nextOf,
  putAt, putAway, readPage, saves, setLine, standsNow, staying, targetHere, targetsFor, viewOf, whereItStands, type Page, type Room, type View,
} from '../../parts/panes/layout.ts'

const BIG: Room = { width: 1194, height: 830 }
const SMALL: Room = { width: 728, height: 572 }
const all = (most: number) => new Set(Array.from({ length: most }, (_, i) => i + 1))
const names = (chat: number) => `Chat ${String(chat)}`
/** Does all of it, one after the other. */
const after = (...does: ((page: Page) => Page)[]) => does.reduce((page, one) => one(page), empty)
const see = (page: Page, room = BIG, ...used: number[]): View => mended(saves(page), undefined, room, used)
/** Moves the line that has this chat right before it, and this one right behind it. */
const line = (page: Page, before: number, behind: number, share: number) => {
  const there = see(page).lines.find((one) => one.before.includes(before) && one.after.includes(behind))
  if (!there) throw new Error('There is no such line.')
  return setLine(there, share)(page)
}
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
        setLine({ along: luck.of(['across', 'down'] as const), row: [{ of: [chat], size: luck.up(900) }, { of: others, size: luck.up(900) }], first: 0 }, luck.next()),
      ])(page)
    }
    // What was made here can be read again as it was. A chat that stood twice would be mended there.
    expect(readPage(saves(page)).isBroken, JSON.stringify(saves(page))).toBe(false)
    const chats = new Set([...all(most)].filter(() => luck.next() > 0.3))
    for (const room of [BIG, SMALL, { width: 340, height: 310 }, { width: 200 + luck.up(2000), height: 200 + luck.up(1500) }]) {
      expectShown(mended(saves(page), chats, room, luck.next() > 0.5 ? [1 + luck.up(most)] : []), room, chats)
    }
  }
})

test('a page that nobody can read gives an empty one, and says that it is broken', () => {
  const all: JsonValue[] = ['', 'x', 4, true, [], {}, { v: 2 }, { v: 1, tabs: 'all' }, { v: 1, tabs: [1, 'two'] }]
  for (const bad of all) {
    expect(readPage(bad).isBroken, JSON.stringify(bad)).toBe(true)
    expectShown(mended(bad, undefined, BIG, []), BIG)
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
  // An empty split is broken too: it is set aside and a readable tab opens.
  const emptySplit = readPage({ v: 1, tabs: [1, 2], places: { along: 'across', parts: [] }, floats: [], windows: [], fills: null, now: null, last: [] })
  expect(emptySplit.isBroken).toBe(true)
  expect(leaves(emptySplit.page.places)).toEqual([1])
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
  expect(see(line(three, 1, 2, 0.01)).rects.get(1)?.width).toBe(320)
  expect(see(line(three, 1, 2, 0.99)).rects.get(2)?.width).toBe(320)
})

test('a line moves only what is at its two sides', () => {
  const before = see(six).rects
  const moved = see(line(six, 1, 2, 0.6)).rects
  expect(moved.get(3)).toEqual(before.get(3))
  const [one = 0, two = 0] = [moved.get(1)?.width, moved.get(2)?.width]
  expect(one / (one + two)).toBeCloseTo(0.6)
  // It says itself how far it can go, so that the third one never has to give anything.
  const most = see(six).lines.find(({ after: behind }) => behind.includes(2))?.most ?? 0
  const far = see(line(six, 1, 2, most)).rects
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

test('one that floats fills the page, and floats again at the same place after that', () => {
  const box = { left: 300, top: 120, width: 510, height: 480 }
  const page = floatAt(2, box)(three)
  const filled = fillPage(2)(page)
  expect([...see(filled).rects]).toEqual([[2, { left: 0, top: 0, ...BIG }]])
  expect(see(filled).page.floats).toEqual([])
  expect(see(dockAgain(2)(filled)).rects.get(2)).toEqual(box)
  // Another one that is brought up takes its place, there and later.
  const other = bringUp(7, 2)(asTab(7)(filled))
  expect([...see(other).rects.keys()]).toEqual([7])
  expect(see(dockAgain(7)(other)).rects.get(7)).toEqual(box)
  expect(inTabs(see(other))).toContain(2)
  expect([...see(bringUp(3, 2)(filled)).rects.keys()]).toEqual([3])
  expect(inTabs(see(bringUp(3, 2)(filled)))).toEqual([1, 2])
})

test('while one chat fills the page, what floated over it is hidden in the tabs and comes back after', () => {
  const box = { left: 300, top: 120, width: 510, height: 480 }
  const secondBox = { left: 100, top: 80, width: 420, height: 400 }
  const page = floatAt(2, box)(three)
  const filled = fillPage(1)(page)
  expect([...see(filled).rects]).toEqual([[1, { left: 0, top: 0, ...BIG }]])
  expect(see(filled).page.floats).toEqual([])
  expect(see(filled).above).toEqual([])
  expect(inTabs(see(filled))).toEqual([2, 3])
  expect(see(dockAgain(1)(filled)).rects.get(2)).toEqual(box)
  expect([...see(dockAgain(1)(filled)).rects.keys()]).toEqual([1, 3, 2])
  // Pressing the hidden floating chat's tab fills the page with it, and back restores all of them.
  const byTab = bringUp(2, 1)(filled)
  expect([...see(byTab).rects.keys()]).toEqual([2])
  expect(see(byTab).floatsAgain).toBe(true)
  expect(inTabs(see(byTab))).toEqual([1, 3])
  expect(see(dockAgain(2)(byTab)).rects.get(2)).toEqual(box)
  // Bringing up another tab replaces the filled chat, not a hidden float.
  const swapped = bringUp(7, 2)(asTab(7)(filled))
  expect([...see(swapped).rects.keys()]).toEqual([7])
  expect(see(dockAgain(7)(swapped)).rects.get(2)).toEqual(box)
  // When one floating chat fills the page, other floating chats are hidden too and come back after.
  const twoFloats = floatAt(4, secondBox)(page)
  const filledFloat = fillPage(2)(twoFloats)
  expect([...see(filledFloat).rects.keys()]).toEqual([2])
  expect(inTabs(see(filledFloat))).toEqual([1, 3, 4])
  expect(see(dockAgain(2)(filledFloat)).rects.get(2)).toEqual(box)
  expect(see(dockAgain(2)(filledFloat)).rects.get(4)).toEqual(secondBox)
})

test('those that float keep their order whoever is used, and the ones used last lie on top', () => {
  const box = { left: 10, top: 10, width: 400, height: 400 }
  const page = after(() => three, floatAt(4, box), floatAt(5, box), floatAt(6, box))
  let view = see(page)
  const uses = (...chats: number[]) => { for (const chat of chats) view = viewOf(page, undefined, BIG, staying(view, [chat])) }
  for (const [chats, above] of [[[4], [5, 6, 4]], [[5], [6, 4, 5]], [[1], [6, 4, 5]], [[6, 2], [4, 5, 6]]] as const) {
    uses(...chats)
    expect(view.above).toEqual(above)
    expect([...view.rects.keys()]).toEqual([1, 2, 3, 4, 5, 6])
  }
  // One that goes somewhere else on the page doesn't change it either.
  expect([...see(moveFloat(4, { left: 50 }, BIG)(page)).rects.keys()]).toEqual([1, 2, 3, 4, 5, 6])
  expect(see(moveFloat(4, { left: 50 }, BIG)(page)).above.at(-1)).toBe(4)
})

test('one that is alone fills nothing: there is no other to go back to', () => {
  const alone = after(bringUp(1, null), asTab(2))
  expect(fillPage(1)(alone).fills).toBeNull()
  expect(closeTab(2)(closeTab(3)(fillPage(1)(three))).fills).toBeNull()
  expect(mended(saves(fillPage(1)(three)), new Set([1]), BIG, []).page.fills).toBeNull()
})

test('one that floats says its place and its size, and at the edge it says that', () => {
  const says = (left: number, top: number, width = 510, height = 480) => standsNow(see(floatAt(2, { left, top, width, height })(three)), 2, BIG, names)
  expect(says(300, 83)).toBe('It floats, 25 percent from the left and 10 percent from the top, 510 wide and 480 high')
  expect(says(0, 83)).toBe('It floats, at the left edge and 10 percent from the top, 510 wide and 480 high')
  expect(says(9_000, 9_000)).toBe('It floats, at the right edge and at the bottom, 510 wide and 480 high')
  expect(says(300, 0)).toBe('It floats, 25 percent from the left and at the top, 510 wide and 480 high')
  // Each step that moves it says something else.
  let page = floatAt(2, { left: 600, top: 300, width: 510, height: 480 })(three)
  for (const by of [{ left: -0.05 * BIG.width }, { top: -0.05 * BIG.height }, { width: -51, height: -48 }]) {
    const next = moveFloat(2, by, BIG)(page)
    expect(standsNow(see(next), 2, BIG, names)).not.toBe(standsNow(see(page), 2, BIG, names))
    page = next
  }
})

// ---------------------------------------------------------------- In a window that hides some

/** Pages that somebody could have made, with chats that the window has no room for. */
function madeUp(luck: ReturnType<typeof chance>): Page {
  const most = 2 + luck.up(9)
  let page = bringUp(1, null)(empty)
  for (let chat = 2; chat <= most; chat++) {
    const there = leaves(page.places)
    const of = luck.next() > 0.7 ? there : [luck.of(there)]
    page = putAt(chat, { side: luck.of(['left', 'right', 'above', 'below'] as const), of })(page)
    if (luck.next() > 0.6) for (const one of luck.of([see(page).lines.slice(0, 1), []])) page = setLine(one, 0.2 + luck.next() * 0.6)(page)
  }
  if (luck.next() > 0.7) page = floatAt(1 + luck.up(most), { left: luck.up(900), top: luck.up(600), width: 320 + luck.up(400), height: 300 + luck.up(300) })(page)
  return asTab(most + 1)(page)
}
const ROOMS: readonly Room[] = [BIG, { width: 954, height: 692 }, SMALL]
const edges = (view: View, chats: readonly number[]) => {
  const all = chats.flatMap((chat) => view.rects.get(chat) ?? [])
  return {
    left: Math.min(...all.map((one) => one.left)), right: Math.max(...all.map((one) => one.left + one.width)),
    top: Math.min(...all.map((one) => one.top)), bottom: Math.max(...all.map((one) => one.top + one.height)),
  }
}

test('in every window a chat lands where the page says, and nobody who showed goes away for it', () => {
  const luck = chance(21)
  let [tried, withHidden] = [0, 0]
  for (let round = 0; round < 250; round++) {
    const page = madeUp(luck)
    for (const room of ROOMS) {
      const view = viewOf(page, undefined, room, luck.next() > 0.5 ? [1 + luck.up(page.tabs.length)] : [])
      const docked = leaves(view.page.places)
      const chat = luck.of([...view.rects.keys(), ...inTabs(view)])
      const others = docked.filter((one) => one !== chat)
      const ways = [
        ...targetsFor(view, chat, room),
        // What the keys do, and the edges of the page.
        ...(['left', 'right', 'above', 'below'] as const).flatMap((side) => directly(view, chat, side) ?? []),
        ...(others.length > 1 ? (['left', 'right', 'below'] as const).map((side) => ({ side, of: others })) : []),
      ].map(({ side, of }) => targetHere(view, chat, { side, of }, room))
      const from = `${JSON.stringify(saves(page))} ${JSON.stringify(room)} ${String(chat)}`
      for (const target of ways) {
        if (!target.fits) continue
        tried += 1
        if (leaves(page.places).length > docked.length) withHidden += 1
        const next = viewOf(putAt(chat, target)(page), undefined, room, staying(view, [chat]))
        const what = `${from} ${JSON.stringify(target)}`
        const stay = [...view.rects.keys()].filter((one) => target.side !== 'instead' || !target.of.includes(one))
        expect([...next.rects.keys()], what).toEqual(expect.arrayContaining([chat, ...stay]))
        if (target.side === 'instead') continue
        const [here, there] = [edges(next, [chat]), edges(next, target.of)]
        const apart = { left: there.left - here.right, right: here.left - there.right, above: there.top - here.bottom, below: here.top - there.bottom }[target.side]
        expect(apart, what).toBeCloseTo(GAP, 1)
        // And as long as that side is, unless another one had room again beside them.
        if ([...next.rects.keys()].some((one) => one !== chat && !view.rects.has(one))) continue
        const [mine, theirs] = target.side === 'left' || target.side === 'right' ? [[here.top, here.bottom], [there.top, there.bottom]] : [[here.left, here.right], [there.left, there.right]]
        mine.forEach((edge, i) => { expect(edge, what).toBeCloseTo(theirs[i] ?? 0, 1) })
      }
    }
  }
  expect(tried).toBeGreaterThan(2_000)
  expect(withHidden).toBeGreaterThan(400)
}, 30_000)

const rounds = process.env['NIGHT'] === '1' ? 500 : 50

test('in every window a line stands where it was moved to, and moves nothing else', () => {
  const luck = chance(5)
  let tried = 0
  for (let round = 0; round < rounds; round++) {
    const page = madeUp(luck)
    for (const room of ROOMS) {
      const view = viewOf(page, undefined, room, [])
      if (view.lines.length === 0) continue
      const one = luck.of(view.lines)
      const share = one.least + luck.next() * (one.most - one.least)
      const next = viewOf(setLine(one, share)(page), undefined, room, staying(view, []))
      const what = `${JSON.stringify(saves(page))} ${JSON.stringify(room)} ${JSON.stringify(one)} ${String(share)}`
      tried += 1
      expect([...next.rects.keys()], what).toEqual([...view.rects.keys()])
      const there = next.lines.find(({ before, after: behind }) => before.join() === one.before.join() && behind.join() === one.after.join())
      expect(there?.at, what).toBeCloseTo(share, 1)
      expect(Math.abs((there?.at ?? 0) - share), what).toBeLessThan(0.004)
      for (const [chat, box] of view.rects) {
        if ([...one.before, ...one.after].includes(chat)) continue
        for (const side of ['left', 'top', 'width', 'height'] as const) expect(Math.abs((next.rects.get(chat)?.[side] ?? 0) - box[side]), what).toBeLessThan(1)
      }
    }
  }
  expect(tried).toBeGreaterThan(rounds * 2)
})

test('whoever only goes to another chat in a small window changes nothing there', () => {
  const luck = chance(11)
  for (let round = 0; round < rounds; round++) {
    const page = madeUp(luck)
    for (const room of ROOMS) {
      const view = viewOf(page, undefined, room, [])
      for (const chat of view.rects.keys()) {
        const next = viewOf(page, undefined, room, staying(view, [chat]))
        expect(new Set(next.rects.keys()), JSON.stringify(saves(page))).toEqual(new Set(view.rects.keys()))
        expect(next.now).toBe(chat)
      }
    }
  }
})

test('a tab that is pressed in a small window comes up for the one that was used last', () => {
  const view = see(six, SMALL)
  const [one = 0, other = 0] = view.rects.keys()
  // It has a place on the page already, only no room. Beside each of the two it would have some.
  const hidden = 2
  expect(inTabs(view)).toContain(hidden)
  for (const [goes, stays] of [[one, other], [other, one]] as const) {
    const next = viewOf(bringUp(hidden, goes)(six), undefined, SMALL, staying(view, [hidden], goes))
    expect(new Set(next.rects.keys())).toEqual(new Set([stays, hidden]))
  }
})

// ---------------------------------------------------------------- How much is kept

/** 200 KB: `PREF` in `crates/core/src/sizes.rs`. */
const MOST = 200 * 1024

test('nobody who opens chats by hand meets an end', () => {
  let page = three
  for (let chat = 10; chat < 2_000; chat++) page = asTab(chat)(page)
  expect(page.tabs).toHaveLength(1_993)
  for (let chat = 10; chat < 100; chat++) page = putAt(chat, { side: 'right', of: [] })(page)
  for (let chat = 100; chat < 200; chat++) page = floatAt(chat, { left: 0, top: 0, width: 400, height: 400 })(page)
  for (let chat = 200; chat < 300; chat++) page = intoWindow(chat)(page)
  expect([leaves(page.places).length, page.floats.length, page.windows.length, page.tabs.length]).toEqual([93, 100, 100, 1_993])
  expect(readPage(saves(page))).toMatchObject({ isBroken: false })
})

test('whatever is in a broken file, what is kept of it isn’t more than the server takes', () => {
  const big = (i: number) => 9_007_199_254_740_991 - i
  const many = (most: number) => Array.from({ length: most }, (_, i) => big(i))
  const none = { v: 1, tabs: [], places: null, floats: [], windows: [], fills: null, now: null, last: [] }
  const floats = many(4_000).map((chat) => ({ chat, left: -99_999, top: -99_999, width: 99_999, height: 99_999 }))
  const nested = many(4_000).reduce<unknown>((is, chat, i) => ({ along: i % 2 ? 'across' : 'down', parts: [{ is: chat, share: 0.1234 }, { is, share: 0.8766 }] }), 1)
  const pages = {
    tabs: { ...none, tabs: many(12_000) },
    windows: { ...none, windows: many(11_000) },
    floats: { ...none, floats },
    'chats beside each other': { ...none, places: { along: 'across', parts: many(5_000).map((is) => ({ is, share: 0.001 })) } },
    'chats in each other': { ...none, places: nested },
    'last words': { ...none, last: many(9_000).map((i) => `${String(i)} and more`) },
    'one long word': { ...none, last: ['x'.repeat(190_000)] },
    everything: { v: 1, tabs: many(4_000), windows: many(8_000).slice(6_000), floats: floats.slice(0, 1_500), places: { along: 'down', parts: many(9_900).slice(8_400).map((is) => ({ is, share: 0.001 })) }, fills: null, now: null, last: many(3_000).map(String) },
  }
  for (const [what, saved] of Object.entries(pages)) {
    const { page, isBroken } = readPage(saved as never)
    // What is left out is set aside with all the rest.
    expect(isBroken, what).toBe(true)
    expect(JSON.stringify(saves(page)).length, what).toBeLessThan(MOST)
    let after = page
    // And after the next changes it isn't more either.
    for (let chat = 1; chat < 6; chat++) after = [asTab(chat), intoWindow(chat + 100), floatAt(chat + 200, { left: 0, top: 0, width: 400, height: 400 }), putAt(chat + 300, { side: 'right', of: [] })].reduce((now, one) => one(now), after)
    expect(JSON.stringify(saves(after)).length, what).toBeLessThan(MOST)
    expect(readPage(saves(after)).isBroken, what).toBe(false)
    expectShown(mended(saved as never, undefined, BIG, []), BIG)
  }
})
