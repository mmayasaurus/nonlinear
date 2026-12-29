import { afterEach, expect, test } from 'vitest'
import { Listed, row } from '../../store/listed.ts'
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
async function open(server: Listed) {
  const store = new Store(server)
  stores.push(store)
  store.start()
  const setAside: unknown[] = []
  const keeper = new Keeper({ keep: (page) => { store.setPref(PAGE, page) }, setAside: (page) => { setAside.push(page) }, now: () => performance.now() })
  await until('the first load', () => store.basics() !== undefined)
  let heard: unknown
  const hear = () => {
    const now = store.pref(PAGE)
    if (now === heard) return
    heard = now
    keeper.hear(now)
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
