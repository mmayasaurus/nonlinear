import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Store } from '../../store/store.ts'
import type { Op } from '../../wire/Op.ts'
import { OnTheirWay } from './on-their-way.ts'

// The order of things that a browser test can't hold still. Everything else is tried on a real
// server, in tests/real-usage.spec.ts.

const told = vi.hoisted(() => vi.fn())
vi.mock('../../parts/toast.tsx', () => ({ toast: told }))

let page: EventTarget
beforeEach(() => {
  told.mockClear()
  page = new EventTarget()
  vi.stubGlobal('window', page)
})
afterEach(() => { vi.unstubAllGlobals() })

/** A store that answers when the test says so. */
function aStore() {
  const sending: { name: string; done: () => void; until: AbortSignal | undefined }[] = []
  const asked: { op: Op; yes: () => void; no: (why: string) => void }[] = []
  const names = new Map<string, string>()
  const unsaved: { key: number; canDrop: boolean; mayBeDone: boolean; needsYou: boolean; drop: () => void }[] = []
  const store = {
    calledNow: (id: string) => names.get(id) ?? id,
    showsItself: () => () => undefined,
    unsaved: () => unsaved,
    sendFile: (file: File, how: { until?: AbortSignal }) => new Promise((resolve) => sending.push({ name: file.name, done: () => { resolve({ sha: `sha of ${file.name}`, size: file.size }) }, until: how.until })),
    send: (op: Op) => ({ key: asked.length + 1, answer: new Promise((yes, no) => asked.push({ op, yes: () => { yes(null) }, no: (why) => { no(new Error(why)) } })) }),
  }
  return { store: store as unknown as Store, sending, asked, names, unsaved }
}
const text = (name: string) => new File(['x'], name)
const takes = ({ name, sha }: { name: string; sha: string }): Op => ({ attach: { issue: 'TST-1', name, sha } })
const later = () => new Promise((resolve) => setTimeout(resolve))
const states = (all: OnTheirWay, place = 'TST-1') => all.of(place).map(({ name, state }) => `${name} ${state}`)

test('they go one after the other, and "attached" waits for the yes of the server', async () => {
  const { store, sending, asked } = aStore()
  const all = new OnTheirWay(store)
  all.add('TST-1', [text('a'), text('b')], takes)
  expect(states(all)).toEqual(['a going', 'b next'])
  sending[0]?.done()
  await later()
  expect(asked.map(({ op }) => op)).toEqual([{ attach: { issue: 'TST-1', name: 'a', sha: 'sha of a' } }])
  expect(states(all)).toEqual(['a going', 'b going'])
  asked[0]?.yes()
  await later()
  expect(states(all)).toEqual(['a attached', 'b going'])
})

test('one that is stopped when its last byte is there isn’t attached', async () => {
  const { store, sending, asked } = aStore()
  const all = new OnTheirWay(store)
  all.add('TST-1', [text('a')], takes)
  sending[0]?.done()
  all.stop(all.of('TST-1')[0]?.key ?? '')
  await later()
  expect(states(all)).toEqual(['a stopped'])
  expect(sending[0]?.until?.aborted).toBe(true)
  expect(asked).toEqual([])
})

test('one that the server was asked to attach isn’t said to be stopped, unless it surely never heard of it', async () => {
  const { store, sending, asked, unsaved } = aStore()
  const all = new OnTheirWay(store)
  all.add('TST-1', [text('a')], takes)
  sending[0]?.done()
  await later()
  const drop = vi.fn(() => { asked[0]?.no('You let this go.') })
  unsaved.push({ key: 1, canDrop: true, mayBeDone: true, needsYou: false, drop })
  all.stopAll('TST-1')
  expect(states(all)).toEqual(['a going'])
  unsaved[0] = { key: 1, canDrop: true, mayBeDone: false, needsYou: false, drop }
  all.stopAll('TST-1')
  await later()
  expect(drop).toHaveBeenCalledOnce()
  expect(states(all)).toEqual(['a stopped'])
})

test('they stay with an issue that goes to another team, and a no is said at the edge if nobody looks', async () => {
  const { store, sending, asked, names } = aStore()
  const all = new OnTheirWay(store)
  const leaves = all.shows('TST-1')
  all.add('TST-1', [text('a')], takes)
  names.set('TST-1', 'NEW-4')
  expect(states(all, 'NEW-4')).toEqual(['a going'])
  leaves()
  sending[0]?.done()
  await later()
  asked[0]?.no('Its name is odd.')
  await later()
  expect(states(all, 'NEW-4')).toEqual(['a refused'])
  expect(told).toHaveBeenCalledWith(expect.objectContaining({ text: '“a” wasn’t attached.', note: 'Its name is odd.' }))
})

test('what is too big isn’t sent, and doesn’t hold up a window', () => {
  const { store, sending } = aStore()
  const all = new OnTheirWay(store)
  const big = text('big')
  Object.defineProperty(big, 'size', { value: 501 * 1024 * 1024 })
  all.add('TST-1', [big], takes)
  expect(states(all)).toEqual(['big too_big'])
  expect(sending).toEqual([])
  const detail = { how: 'begin', state: 'done' }
  page.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
  expect(detail.state).toBe('done')
})
