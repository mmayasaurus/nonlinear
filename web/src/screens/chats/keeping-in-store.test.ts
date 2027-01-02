import { afterEach, expect, test } from 'vitest'
import { Listed, row } from '../../store/listed.ts'
import { prefOf } from '../../store/ops.ts'
import { Store } from '../../store/store.ts'
import type { ChatNews } from '../../wire/ChatNews.ts'
import { finishCopy } from './live.tsx'
import { Keeper } from './keeping.ts'
import { asTab, beside, bringUp, closeTab, readPage, saves, type Change } from '../../parts/panes/layout.ts'

// The same rule as in `keeping.test.ts`, with the store that the window really has: two of them,
// at one server that answers by a list.

test('a reply from before a restore cannot write or open a draft in the restored chat', () => {
  const writes: unknown[] = []
  let data = 1
  const store = { whichData: () => data, write: (...args: unknown[]) => { writes.push(args) } }
  const sent = store.whichData()
  data++
  finishCopy(store, sent, 7, [], (id) => { writes.push(id) })
  expect(writes).toEqual([])
})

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

test('followWords shares one stream across open chats, routes pieces, and reconnects after going away', async () => {
  const server = new Listed([row('TST-1')])
  const { store } = await open(server)
  const one: ChatNews[] = []
  const two: ChatNews[] = []
  const stopOne = store.followWords(1, (news) => { one.push(news) })
  const stopTwo = store.followWords(2, (news) => { two.push(news) })
  await until('one shared stream for both chats', () => server.wordStreams.length === 1 && server.wordStreams[0]?.join() === '1,2')
  server.sayNews({ chat: 1, said: 10, words: 'Hel', piece: 1, whole: true })
  server.sayNews({ chat: 2, state: 'writes' })
  expect(one).toEqual([{ chat: 1, said: 10, words: 'Hel', piece: 1, whole: true }])
  expect(two).toEqual([{ chat: 2, state: 'writes' }])

  server.sayNews({ chat: 2, state: 'quiet' })
  // Closing chat 2 restarts the stream with only chat 1; reconnect restores it after going away.
  stopTwo()
  await until('stream narrowed to chat 1', () => server.wordStreams.length === 1 && server.wordStreams[0]?.join() === '1')
  server.goAway()
  await until('away', () => store.standing().is === 'away')
  server.comeBack()
  store.tryNow()
  await until('words stream restored', () => store.standing().is === 'here' && server.wordStreams.length === 1 && server.wordStreams[0]?.join() === '1')
  server.sayNews({ chat: 1, said: 10, words: 'lo', piece: 2, whole: false })
  expect(one.at(-1)).toEqual({ chat: 1, said: 10, words: 'lo', piece: 2, whole: false })

  // Words can arrive before the state. A new reader needs the whole answer.
  stopOne()
  expect(server.wordStreams).toEqual([])
  const stopPlan = store.followWords(1, (news) => { one.push(news) })

  // The same quiet chat moves from Plan to the issue panel and then to Chats.
  server.sayNews({ chat: 1, state: 'quiet' })
  const stream = server.wordStreams[0]
  stopPlan()
  const stopPanel = store.followWords(1, (news) => { one.push(news) })
  stopPanel()
  const stopChat = store.followWords(1, (news) => { one.push(news) })
  expect(server.wordStreams[0]).toBe(stream)
  stopChat()
  await until('stream closed with last chat', () => server.wordStreams.length === 0)
})
