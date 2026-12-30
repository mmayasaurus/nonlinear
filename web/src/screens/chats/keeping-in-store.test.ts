import { afterEach, expect, test } from 'vitest'
import { Listed, row } from '../../store/listed.ts'
import { prefOf } from '../../store/ops.ts'
import { Store } from '../../store/store.ts'
import { Keeper } from './keeping.ts'
import { asTab, beside, bringUp, closeTab, readPage, saves, type Change } from './layout.ts'

// The same rule as in `keeping.test.ts`, with the store that the window really has: two of them,
// at one server that answers by a list.

const PAGE = 'chats.page'
const stores: Store[] = []
afterEach(() => { for (const store of stores.splice(0)) store.close() })

async function until(what: string, so: () => boolean) {
  await expect.poll(so, { message: what, interval: 5, timeout: 5_000 }).toBe(true)
}

/** A window: its store, and what keeps the page in it, told of each change as React would. */
async function open(server: Listed, now: () => number = () => performance.now()) {
  const store = new Store(server)
  stores.push(store)
  store.start()
  const setAside: unknown[] = []
  const keeper = new Keeper({ keep: (page) => { store.setPref(PAGE, page) }, setAside: (page) => { setAside.push(page) }, now })
  await until('the first load', () => store.basics() !== undefined)
  let heard: { page: unknown; waiting: boolean } | undefined
  const hear = () => {
    const page = store.pref(PAGE)
    const waiting = store.unsaved().some(({ op, needsYou }) => !needsYou && prefOf(op)?.key === PAGE)
    if (heard && heard.page === page && heard.waiting === waiting) return
    heard = { page, waiting }
    keeper.hear(page, waiting)
  }
  store.subscribe(hear)
  hear()
  return { store, does: (change: Change) => { keeper.change(change) }, tabs: () => readPage(store.pref(PAGE)).page.tabs, setAside }
}
const three = [bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'below', of: [2] })].reduce((page, one) => one(page), readPage(null).page)

test('two windows with the real store change the page at the same moment, and both changes stay', async () => {
  const server = new Listed([row('TST-1')])
  server.basics = { ...server.basics, prefs: { [PAGE]: saves(three) } }
  const [one, other] = [await open(server), await open(server)]
  one.does(asTab(7))
  other.does(closeTab(3))
  await until('both to have both', () => [one, other].every(({ tabs }) => tabs().join() === '1,2,7'))
  await until('all to be saved', () => !one.store.hasUnsaved() && !other.store.hasUnsaved())
  expect(readPage(server.basics.prefs[PAGE]).page.tabs).toEqual([1, 2, 7])
})

test('two windows with the real store keep both changes after Nonlinear is away for eleven seconds', async () => {
  const two = [bringUp(1, null), beside(2, { side: 'right', of: [1] })].reduce((page, one) => one(page), readPage(null).page)
  const server = new Listed([row('TST-1')])
  server.basics = { ...server.basics, prefs: { [PAGE]: saves(two) } }
  let clock = 0
  const [one, other] = [await open(server, () => clock), await open(server, () => clock)]
  server.goAway()
  await until('both away', () => one.store.standing().is === 'away' && other.store.standing().is === 'away')
  one.does(asTab(3))
  other.does(closeTab(2))
  clock += 11_000
  server.comeBack()
  one.store.tryNow()
  other.store.tryNow()
  await until('all to be saved', () => !one.store.hasUnsaved() && !other.store.hasUnsaved())
  await until('both to have both', () => [one, other].every(({ tabs }) => tabs().join() === '1,3'))
  expect(readPage(server.basics.prefs[PAGE]).page.tabs).toEqual([1, 3])
})
