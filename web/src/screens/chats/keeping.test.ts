import { expect, test } from 'vitest'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { Keeper } from './keeping.ts'
import { asTab, beside, bringUp, closeTab, floatAt, leaves, moveFloat, readPage, saves, setLine, type Change } from '../../parts/panes/layout.ts'

/** A server with one preference, as the store shows it: each window sees its own change at once,
    until the server has taken it, and then what the server has. Nothing goes on by itself. */
function server(kept: JsonValue | undefined) {
  const at = { kept }
  const line: (() => void)[] = []
  const aside: JsonValue[] = []
  const open = () => {
    const own: JsonValue[] = []
    const shows = () => own.at(-1) ?? at.kept
    let clock = 0
    const keeper = new Keeper({
      keep: (value) => {
        own.push(value)
        line.push(() => {
          at.kept = value
          own.shift()
        })
      },
      setAside: (value) => { aside.push(value) },
      now: () => clock,
    })
    keeper.hear(shows(), own.length > 0)
    return {
      does: (change: Change) => { keeper.change(change) },
      hears: () => { keeper.hear(shows(), own.length > 0) },
      dropOwn: () => {
        own.shift()
        line.shift()
        keeper.hear(shows(), own.length > 0)
      },
      later: (by: number) => { clock += by },
      page: () => readPage(shows()).page,
      saves: () => own.length,
    }
  }
  /** The server takes the next one, or all that waits. Then every window hears of it. */
  const goesOn = (windows: { hears: () => void }[], most = 200) => {
    for (let i = 0; i < most && line.length > 0; i++) {
      line.shift()?.()
      for (const one of windows) one.hears()
    }
    expect(line.length, 'it comes to rest').toBe(most === 200 ? 0 : line.length)
  }
  return { at, aside, line, open, goesOn }
}
const three = [bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'below', of: [2] })].reduce((page, one) => one(page), readPage(null).page)

test('two windows change the page at the same moment, and nothing of either is lost', () => {
  const all = server(saves(three))
  const [one, other] = [all.open(), all.open()]
  one.does(asTab(7))
  other.does(closeTab(3))
  all.goesOn([one, other])
  for (const window of [one, other]) {
    expect(window.page().tabs).toEqual([1, 2, 7])
    expect(leaves(window.page().places)).toEqual([1, 2])
  }
})

test('that is so in whatever order the changes come', () => {
  for (let seed = 1; seed < (process.env['NIGHT'] === '1' ? 1_000 : 100); seed++) {
    let luck = seed * 7_919
    const up = (to: number) => (luck = (luck * 48_271) % 2_147_483_647) % to
    const all = server(saves(three))
    const windows = [all.open(), all.open(), all.open()]
    // Each window opens chats of its own, and closes one of those that were there.
    for (let step = 0; step < 12; step++) {
      const which = up(3)
      windows[which]?.does(step < 9 ? asTab(10 + step) : closeTab(1 + which))
      if (up(2)) all.goesOn(windows, 1)
    }
    all.goesOn(windows)
    const { tabs } = readPage(all.at.kept).page
    expect(tabs, `seed ${String(seed)}`).toEqual(expect.arrayContaining(Array.from({ length: 9 }, (_, i) => 10 + i)))
  }
})

test('whoever only hears of a change writes nothing', () => {
  const all = server(saves(three))
  const [one, other] = [all.open(), all.open()]
  one.does(asTab(7))
  all.goesOn([one, other], 1)
  expect(other.page().tabs).toContain(7)
  expect(other.saves()).toBe(0)
  expect(all.line).toHaveLength(0)
})

test('several changes in one moment go on from each other', () => {
  const all = server(undefined)
  const one = all.open()
  one.does(bringUp(1, null))
  one.does(asTab(2))
  one.does(asTab(3))
  all.goesOn([one])
  expect(readPage(all.at.kept).page.tabs).toEqual([1, 2, 3])
})

test('a page that comes back from before is no change of somebody else', () => {
  const all = server(saves(three))
  const one = all.open()
  const before = all.at.kept
  one.does(asTab(7))
  all.goesOn([one])
  // A refusal takes it back, and a backup can too: it isn't sent again and again.
  all.at.kept = before
  one.hears()
  expect(one.saves()).toBe(0)
  expect(one.page().tabs).toEqual([1, 2, 3])
})

test('what was changed long ago isn’t done again', () => {
  const all = server(saves(three))
  const [one, other] = [all.open(), all.open()]
  one.does(closeTab(3))
  all.goesOn([one, other])
  one.later(60_000)
  all.at.kept = saves({ ...three, last: ['somebody'] })
  one.hears()
  expect(one.page().tabs).toEqual([1, 2, 3])
})

test('a page that nobody can read is set aside once, and nothing is written before somebody does something', () => {
  const all = server('scrambled')
  const one = all.open()
  one.hears()
  one.hears()
  expect(all.aside).toEqual(['scrambled'])
  expect(one.saves()).toBe(0)
  one.does(bringUp(4, null))
  all.goesOn([one])
  expect(readPage(all.at.kept)).toMatchObject({ isBroken: false, page: { tabs: [4] } })
  expect(all.aside).toEqual(['scrambled'])
})

test('a change that changes nothing isn’t written', () => {
  const all = server(saves(three))
  const one = all.open()
  one.does(asTab(2))
  // Each of these makes a page of its own that says the same.
  one.does(bringUp(three.now ?? 0, null))
  one.does(setLine({ along: 'across', row: [{ of: [1], size: 100 }, { of: [2, 3], size: 100 }], first: 0 }, 0.5))
  expect(one.saves()).toBe(0)
})

test('after many changes in a row, one of another window makes none of them again', () => {
  const box = { left: 0, top: 0, width: 400, height: 400 }
  const all = server(saves(floatAt(2, box)(three)))
  const [one, other] = [all.open(), all.open()]
  // As a key that is held down does it.
  for (let step = 1; step <= 45; step++) {
    one.does(floatAt(2, { ...box, left: step * 5 }))
    all.goesOn([one, other])
  }
  other.does(asTab(7))
  all.goesOn([one, other])
  for (const window of [one, other]) expect(window.page()).toMatchObject({ floats: [{ chat: 2, left: 225 }], tabs: [1, 2, 3, 7] })
  // The same if the many changes are the other window's: the one from here isn't made again on top.
  one.does(floatAt(2, { ...box, left: 10 }))
  all.goesOn([one, other])
  for (let step = 1; step <= 45; step++) {
    other.does(moveFloat(2, { left: 5 }, { width: 1_200, height: 800 }))
    all.goesOn([one, other])
  }
  expect(one.page().floats).toMatchObject([{ left: 235 }])
})

test('a change that was written over is made again, also if it was heard of once before', () => {
  const all = server(saves(three))
  const [one, other, third] = [all.open(), all.open(), all.open()]
  one.does(asTab(7))
  // The third one writes on top of what was there before all that.
  third.does(asTab(9))
  all.line.push(...all.line.splice(1, 1))
  all.goesOn([one, other], 1)
  other.does(asTab(8))
  all.line.push(...all.line.splice(0, 1))
  all.goesOn([one, other, third], 1)
  expect(one.page().tabs).toEqual([1, 2, 3, 7, 8])
  all.goesOn([one, other, third])
  for (const window of [one, other, third]) expect([...window.page().tabs].sort()).toEqual([1, 2, 3, 7, 8, 9])
})

test('change words keep full UUID entropy', () => {
  const all = server(saves(three))
  const one = all.open()
  one.does(asTab(7))
  all.goesOn([one])
  const { last } = readPage(all.at.kept).page
  expect(last).toHaveLength(2)
  for (const word of last) expect(word).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  expect(readPage(all.at.kept).isBroken).toBe(false)
})

test('two windows delayed for eleven seconds while waiting to save still keep both changes', () => {
  const two = [bringUp(1, null), beside(2, { side: 'right', of: [1] })].reduce((page, one) => one(page), readPage(null).page)
  const all = server(saves(two))
  const [one, other] = [all.open(), all.open()]
  one.does(asTab(3))
  other.does(closeTab(2))
  one.later(11_000)
  other.later(11_000)
  all.goesOn([one, other])
  for (const window of [one, other]) expect(window.page().tabs).toEqual([1, 3])
})

test('a waiting change that is dropped or refused is not replayed when another window changes the page later', () => {
  const two = [bringUp(1, null), beside(2, { side: 'right', of: [1] })].reduce((page, one) => one(page), readPage(null).page)
  const all = server(saves(two))
  const [one, other] = [all.open(), all.open()]
  one.does(asTab(3))
  one.dropOwn()
  expect(one.page().tabs).toEqual([1, 2])
  other.does(asTab(4))
  all.goesOn([one, other])
  for (const window of [one, other]) expect(window.page().tabs).toEqual([1, 2, 4])
})

test('an earlier saved change still expires after ten seconds even if a later change waits eleven seconds', () => {
  const all = server(saves(three))
  const [one, other] = [all.open(), all.open()]
  one.does(closeTab(3))
  all.goesOn([one, other])
  one.later(5_000)
  other.later(5_000)
  one.does(asTab(7))
  one.later(11_000)
  other.later(11_000)
  // Another window overwrites with a page that has tab 3 back (and neither of one's changes).
  all.goesOn([one])
  all.at.kept = saves({ ...three, last: ['somebody'] })
  one.hears()
  all.goesOn([one])
  // The change from 16 seconds ago (closeTab(3)) has expired, while the one saved just now (asTab(7)) stays.
  expect(one.page().tabs).toEqual([1, 2, 3, 7])
})
