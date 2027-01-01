import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { ToastWords } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { Listed, row, type Held } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import { words } from '../../store/words.ts'
import type { FileView } from '../../wire/FileView.ts'
import type { Op } from '../../wire/Op.ts'
import { MOST } from './kinds.ts'
import { toIssue, withVersions } from './live.ts'
import { readNotes, writeNotes, type Noted } from './noted.ts'
import { OnTheirWay } from './on-their-way.ts'

// The order of things that a browser test can't hold still. Everything else is tried on a real
// server, in tests/real-usage.spec.ts.

const told = vi.hoisted(() => vi.fn<(words: ToastWords) => () => void>())
vi.mock('../../parts/toast.tsx', () => ({ toast: told }))

let page: EventTarget
let kept: Map<string, string>
beforeEach(() => {
  told.mockReset()
  told.mockImplementation(() => () => undefined)
  page = Object.assign(new EventTarget(), { location: { pathname: '/usage' } })
  kept = new Map()
  vi.stubGlobal('window', page)
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => { kept.set(key, value) },
    removeItem: (key: string) => { kept.delete(key) },
  })
  // As a page that has just begun.
  writeNotes([])
})
afterEach(() => { vi.unstubAllGlobals() })

interface Call {
  key: number
  first: number
  canDrop: boolean
  mayBeDone: boolean
  needsYou: boolean
  says: string
  drop: () => void
  again: () => void
}

/** A store that answers when the test says so. */
function aStore({ versions = [] as string[], ...has }: { versions?: string[]; trash?: () => Promise<number[]>; files?: number[] } = {}) {
  const sending: { name: string; done: () => void; no: (why: string) => void; until: AbortSignal | undefined }[] = []
  const asked: { op: Op; yes: () => void; no: (why: string) => void }[] = []
  const names = new Map<string, string>()
  const unsaved: Call[] = []
  const listeners = new Set<() => void>()
  const store = {
    calledNow: (id: string) => names.get(id) ?? id,
    showsItself: () => () => undefined,
    keepsBeside: () => ({ key: -1, is: () => undefined }),
    unsaved: () => unsaved,
    notNow: () => undefined,
    drafts: () => ({ drafts: {}, states: {} }),
    subscribe: (tell: () => void) => {
      listeners.add(tell)
      return () => { listeners.delete(tell) }
    },
    call: async (op: Op) =>
      'view' in (op as object)
        ? { attachments: (has.files ?? [1]).map((id) => ({ id, name: 'b', versions: versions.map((sha) => ({ sha })) })) }
        : { items: ((await has.trash?.()) ?? []).map((id) => ({ kind: 'file', id: String(id) })) },
    sendFile: (file: File, { until, onProgress }: { until?: AbortSignal; onProgress?: (part: number) => void }) =>
      new Promise((resolve, reject) => {
        onProgress?.(0.5)
        until?.addEventListener('abort', () => { reject(new Error('Stopped')) })
        sending.push({ name: file.name, done: () => { resolve({ sha: `sha of ${file.name}`, size: file.size }) }, no: (why) => { reject(new Error(why)) }, until })
      }),
    send: (op: Op, then?: (said: unknown) => void) => ({
      key: asked.length + 1,
      answer: new Promise((resolve, reject) =>
        asked.push({
          op,
          yes: () => {
            const said = { id: 1, version: asked.length, name: 'a', outside: false }
            then?.(said)
            resolve(said)
          },
          no: (why) => { reject(new Refused(404, { message: why, detail: null, life: null })) },
        })),
    }),
  }
  const draw = () => { for (const tell of [...listeners]) tell() }
  return { store: store as unknown as Store, sending, asked, names, unsaved, draw }
}
const text = (name: string) => new File(['four'], name)
const goes = toIssue('TST-1')
const later = () => new Promise((resolve) => setTimeout(resolve))
const states = (all: OnTheirWay, place = 'TST-1') => all.of(place).map(({ name, state }) => `${name} ${state}`)
const attached = (asked: readonly { op: Op }[]) => asked.map(({ op }) => (op as { attach: { name: string } }).attach.name)
const keyOf = (all: OnTheirWay, at = 0) => all.of('TST-1')[at]?.key ?? ''
/** A call that the server didn't take, or perhaps did. */
const aCall = (is: Partial<Call> = {}): Call => ({ key: 1, first: 1, canDrop: true, mayBeDone: false, needsYou: true, says: 'No.', drop: vi.fn(), again: vi.fn(), ...is })

test('they go one after the other, in the order in which they were chosen, and "attached" waits for the yes of the server', async () => {
  const { store, sending, asked } = aStore()
  const all = new OnTheirWay(store)
  all.add([text('a'), text('b')], goes)
  expect(states(all)).toEqual(['a going', 'b next'])
  expect(all.of('TST-1')[0]).toMatchObject({ sent: 2, size: 4 })
  sending[0]?.done()
  await later()
  expect(asked.map(({ op }) => op)).toEqual([{ attach: { issue: 'TST-1', name: 'a', sha: 'sha of a' } }])
  expect(states(all)).toEqual(['a going', 'b next'])
  asked[0]?.yes()
  await later()
  expect(states(all)).toEqual(['a attached', 'b going'])
  sending[1]?.done()
  await later()
  asked[1]?.yes()
  await later()
  expect(attached(asked)).toEqual(['a', 'b'])
  expect(states(all)).toEqual(['a attached', 'b attached'])
  expect(all.of('TST-2')).toEqual([])
})

test('one that is stopped is never attached, and the next one goes', async () => {
  const { store, sending, asked } = aStore()
  const all = new OnTheirWay(store)
  all.add([text('a'), text('b'), text('c')], goes)
  all.stop(keyOf(all))
  await later()
  expect(sending[0]?.until?.aborted).toBe(true)
  expect(states(all)).toEqual(['a stopped', 'b going', 'c next'])
  all.stopAll('TST-1')
  await later()
  expect(states(all)).toEqual(['a stopped', 'b stopped', 'c stopped'])
  expect(asked).toEqual([])
})

test('one that is stopped when its last byte is there isn’t attached', async () => {
  const { store, sending, asked } = aStore()
  const all = new OnTheirWay(store)
  all.add([text('a')], goes)
  leave('stayed', 'saving')
  const stop = told.mock.lastCall?.[0].action
  sending[0]?.done()
  all.add([text('b')], goes)
  stop?.onPress()
  await later()
  expect(states(all)).toEqual(['a stopped', 'b going'])
  expect(asked).toEqual([])
})

test('one that the server was asked to attach isn’t said to be stopped, unless it surely never heard of it', async () => {
  const { store, sending, asked, unsaved } = aStore()
  const all = new OnTheirWay(store)
  all.add([text('a')], goes)
  sending[0]?.done()
  await later()
  const drop = vi.fn(() => { asked[0]?.no('You let this go.') })
  unsaved.push(aCall({ mayBeDone: true, needsYou: false, drop }))
  all.stopAll('TST-1')
  expect(states(all)).toEqual(['a going'])
  unsaved[0] = aCall({ needsYou: false, drop })
  all.stopAll('TST-1')
  await later()
  expect(drop).toHaveBeenCalledOnce()
  expect(states(all)).toEqual(['a stopped'])
})

test('one that was refused says why, stays when the next ones come, can be sent again, and can be taken away', async () => {
  const { store, sending, asked } = aStore()
  const all = new OnTheirWay(store)
  all.add([text('a')], goes)
  sending[0]?.no('The disk is full.')
  await later()
  expect(all.of('TST-1')).toMatchObject([{ state: 'refused', why: 'The disk is full.' }])
  all.add([text('b')], goes)
  sending[1]?.done()
  await later()
  asked[0]?.yes()
  await later()
  expect(states(all)).toEqual(['a refused', 'b attached'])
  all.again(keyOf(all))
  sending[2]?.done()
  await later()
  asked[1]?.yes()
  await later()
  expect(attached(asked)).toEqual(['b', 'a'])
  all.takeAway(keyOf(all))
  expect(states(all)).toEqual(['b attached'])
})

test('"Try again" sends the very same call if the server may have done it, and not the file once more', async () => {
  const { store, sending, asked, unsaved, draw } = aStore()
  const all = new OnTheirWay(store)
  all.add([text('a')], goes)
  sending[0]?.done()
  await later()
  // Saved again, a call has another key. `first` stays.
  const call = aCall({ key: 7, mayBeDone: true, again: vi.fn(() => { unsaved[0] = { ...call, needsYou: false } }) })
  unsaved.push(call)
  asked[0]?.no('Something went wrong inside Nonlinear.')
  await later()
  expect(call.drop).not.toHaveBeenCalled()
  expect(states(all)).toEqual(['a refused'])
  all.again(keyOf(all))
  expect(call.again).toHaveBeenCalledOnce()
  // It is refused once more, and then it turns out that it was there.
  draw()
  expect(states(all)).toEqual(['a going'])
  unsaved[0] = { ...call, says: 'Still wrong.' }
  draw()
  await later()
  expect(all.of('TST-1')).toMatchObject([{ state: 'refused', why: 'Still wrong.' }])
  all.again(keyOf(all))
  asked[0]?.yes()
  expect(states(all)).toEqual(['a attached'])
  expect(sending).toHaveLength(1)
  expect(asked).toHaveLength(1)
})

test('they stay with an issue that goes to another team, and a no is said at the edge if nobody looks', async () => {
  const { store, sending, asked, names } = aStore()
  const all = new OnTheirWay(store)
  const leaves = all.shows('TST-1')
  all.add([text('a')], goes)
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

test('a page that shows only some of the files of an issue speaks for no other', async () => {
  const { store, sending } = aStore()
  const all = new OnTheirWay(store)
  all.shows('TST-1', ({ file }) => file === 2)
  all.add([text('a')], { ...goes, file: 2 })
  sending[0]?.no('Broken.')
  await later()
  expect(told).not.toHaveBeenCalled()
  all.add([text('b')], { ...goes, file: 1 })
  sending[1]?.no('Broken.')
  await later()
  expect(told).toHaveBeenCalledOnce()
  expect(told.mock.lastCall?.[0].text).toBe('“b” wasn’t attached.')
})

test('whoever needs to know as what a file was attached hears it, and "Try again" is the same file', async () => {
  const { store, sending, asked } = aStore()
  const all = new OnTheirWay(store)
  const file = text('a')
  const first = all.addOne(file, goes)
  sending[0]?.no('Broken.')
  await expect(first).rejects.toThrow('Broken.')
  const second = all.addOne(file, goes)
  expect(states(all)).toEqual(['a going'])
  sending[1]?.done()
  await later()
  asked[0]?.yes()
  await expect(second).resolves.toMatchObject({ id: 1, version: 1 })
  const third = all.addOne(text('b'), goes)
  all.stopAll('TST-1')
  await expect(third).rejects.toThrow('Upload stopped')
})

test('one whose file was removed for good can only be let go, and one whose issue is away can be tried again', async () => {
  for (const [files, isGone] of [[[1], true], [[1, 3], false]] as const) {
    told.mockClear()
    const { store, sending, asked } = aStore({ files: [...files] })
    const all = new OnTheirWay(store)
    all.add([text('a')], { ...goes, file: 3 })
    sending[0]?.done()
    await later()
    asked[0]?.no('No.')
    await later()
    expect(all.of('TST-1')[0]).toMatchObject({ state: 'refused', why: 'No.', ...(isGone && { isGone }) })
    const [words] = told.mock.lastCall ?? []
    expect(words?.action?.name).toBe(isGone ? 'Dismiss' : 'Try again')
    words?.action?.onPress()
    expect(states(all)).toEqual(isGone ? [] : ['a going'])
    all.stopAll('TST-1')
  }
})

test('nobody says that a file is gone if the trash couldn’t be read: it can lie there', async () => {
  const { store, sending, asked } = aStore({ files: [1], trash: () => Promise.reject(new Error('The disk is broken.')) })
  const all = new OnTheirWay(store)
  all.add([text('a')], { ...goes, file: 3 })
  sending[0]?.done()
  await later()
  asked[0]?.no('No.')
  await later()
  expect(all.of('TST-1')).toEqual([{ key: keyOf(all), name: 'a', size: 4, file: 3, state: 'refused', why: 'No.' }])
  expect(told.mock.lastCall?.[0].action?.name).toBe('Try again')
})

test('one that is stopped before its old file is put back leaves that where it is, and later it says that it is back', async () => {
  for (const comes of ['before', 'while'] as const) {
    let look: () => void = () => undefined
    let isFirst = true
    const { store, sending, asked } = aStore({
      // The first answer is about the refusal. The second one comes when the test says so.
      trash: () => {
        if (!isFirst) return new Promise((resolve) => { look = () => { resolve([3]) } })
        isFirst = false
        return Promise.resolve([3])
      },
    })
    const all = new OnTheirWay(store)
    all.add([text('a')], { ...goes, file: 3 })
    sending[0]?.done()
    await later()
    asked[0]?.no('It is in Trash.')
    await later()
    all.again(keyOf(all))
    sending[1]?.done()
    await later()
    // The bytes are there, but the call to attach them still waits for the look in Trash.
    expect(leave('begin', 'done')).toBe('saving')
    if (comes === 'before') all.stop(keyOf(all))
    look()
    await later()
    if (comes === 'while') all.stop(keyOf(all))
    asked[1]?.yes()
    await later()
    expect(asked.slice(1).map(({ op }) => op)).toEqual(comes === 'before' ? [] : [{ owner: { put_back: [{ kind: 'file', id: '3' }] } }])
    expect(all.of('TST-1')).toEqual([{ key: keyOf(all), name: 'a', size: 4, file: 3, state: 'stopped', ...(comes === 'while' && { isBack: true }) }])
  }
})

const big = text('big.mov')
Object.defineProperty(big, 'size', { value: MOST + 1 })
const leave = (how: string, state: string) => {
  const detail = { how, state }
  page.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
  return detail.state
}

test('what is too big isn’t sent, and doesn’t hold up a window', async () => {
  const { store, sending } = aStore()
  const all = new OnTheirWay(store)
  all.add([big], goes)
  expect(states(all)).toEqual(['big.mov too_big'])
  await expect(all.addOne(big, goes)).rejects.toThrow('500 MB')
  expect(sending).toEqual([])
  expect(leave('begin', 'done')).toBe('done')
})

test('a window that stays says why once, also if that turns out only while it is asked again', async () => {
  const { store, sending, asked } = aStore()
  const all = new OnTheirWay(store)
  all.shows('TST-1')
  all.add([text('a'), text('b')], goes)
  sending[0]?.no('Broken.')
  await later()
  expect(leave('begin', 'saving')).toBe('saving')
  expect(told).not.toHaveBeenCalled()
  sending[1]?.done()
  expect(leave('ask', 'done')).toBe('needs_you')
  expect(leave('ask', 'done')).toBe('needs_you')
  expect(told).toHaveBeenCalledOnce()
  expect(told.mock.lastCall?.[0].text).toBe('This window stays open because 1 file wasn’t attached.')
  // The next try says it anew, and takes the message of the one before away.
  const closes = vi.fn()
  told.mockImplementation(() => closes)
  leave('begin', 'done')
  expect(told).toHaveBeenCalledTimes(2)
  expect(closes).not.toHaveBeenCalled()
  leave('begin', 'done')
  expect(told).toHaveBeenCalledTimes(3)
  expect(closes).toHaveBeenCalledOnce()
  // The old message says one file. It mustn't discard a second that failed since.
  const discard = told.mock.lastCall?.[0].action
  all.add([text('c')], goes)
  await later()
  asked[0]?.yes()
  await later()
  sending[2]?.no('Broken.')
  await later()
  discard?.onPress()
  expect(states(all)).toEqual(['b attached', 'c refused'])
})

const there = (id: number, name: string, ...versions: number[]): FileView => ({ id, name, outside: false, versions: versions.map((version) => ({ version, sha: '', size: 1, author: 'owner', author_is_person: false, at: 0 })) })

test('one that waits says which version it becomes: of its file, or of the first one that has its name', () => {
  const next = (name: string, file?: number) => ({ key: name, name, size: 1, state: 'next' as const, version: null, ...(file !== undefined && { file }) })
  const versions = (all: ReturnType<typeof withVersions>) => all.map((one) => (one.state === 'next' ? one.version : one.state))
  const going = { key: 'x', name: 'x.txt', size: 1, sent: 0, state: 'going' as const }
  expect(versions(withVersions([going, next('a.txt'), next('A.TXT'), next('x.txt'), next('new.txt')], [there(1, 'a.txt', 2, 1)]))).toEqual(['going', 3, 4, 2, null])
  const two = [there(5, 'a.txt', 4), there(1, 'a.txt', 1)]
  expect(versions(withVersions([next('a.txt', 5), next('a.txt'), next('other.txt', 5)], two))).toEqual([5, 2, 6])
  expect(versions(withVersions([next('folder/ Straße  Ä.txt ')], [there(1, 'STRASSE Ä.txt', 2)]))).toEqual([3])
})

// ---- Versions of one file, with the real store ----

/** Waits for something, and never for a time. */
async function until(what: string, so: () => boolean) {
  const began = Date.now()
  while (!so()) {
    if (Date.now() - began > 4_000) throw new Error(`waited too long for: ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
}
const stores: Store[] = []
afterEach(() => { for (const store of stores.splice(0)) store.close() })

/** A server that attaches a file when the test says so. `saved`: which ones it has, in that order. */
async function aServer() {
  const server = new Listed([row('TST-1')])
  const saved: string[] = []
  server.answers['attach'] = (op) => {
    const { name } = (op as { attach: { name: string } }).attach
    saved.push(name)
    return { id: 3, version: saved.length, name, outside: false }
  }
  server.answers['view'] = () => ({ attachments: [{ id: 3, versions: [] }] })
  server.answers['trash'] = () => ({ items: [] })
  server.byHand.add('attach')
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  stores.push(store)
  store.start()
  await until('the store to be there', () => store.standing().is === 'here')
  const all = new OnTheirWay(store)
  all.shows('TST-1')
  const waiting = async (): Promise<Held> => {
    await until('the call', () => server.held.length > 0)
    return server.held[0] as Held
  }
  return {
    server, saved, all, waiting,
    /** The first one gets a fault, after or before the server has saved it. */
    fault: async (isSaved: boolean) => {
      const first = await waiting()
      if (isSaved) first.lose({ done: true })
      const held = await waiting()
      expect(held.call).toEqual(first.call)
      held.refuse(500, 'Nonlinear encountered an error but is still running. Check whether the request went through before trying again.')
      await until('the no', () => states(all)[0]?.endsWith('refused') === true)
      return first.call
    },
  }
}
const third = { ...goes, file: 3 }

test('the next version of a file waits for the yes to the one before, also if that is asked for again', async () => {
  const { server, saved, all, waiting } = await aServer()
  all.add([text('old')], third)
  await waiting()
  all.add([text('new')], third)
  await later()
  expect(server.held.map(({ name }) => name)).toEqual(['attach'])
  expect(states(all)).toEqual(['old going', 'new next'])
  // A reload now loses the new one, and that is said. It can't come before the old one.
  expect(readNotes().map(({ name, sha }) => [name, sha !== undefined])).toEqual([['old', true], ['new', false]])
  // The connection breaks before the server has heard of it.
  server.held[0]?.lose();
  (await waiting()).answer()
  await until('the new one', () => states(all)[1] === 'new going');
  (await waiting()).answer()
  await until('the end', () => states(all).join() === 'old attached,new attached')
  expect(saved).toEqual(['old', 'new'])
})

test('the next version waits for one that was refused, until that is tried again or let go', async () => {
  for (const [isSaved, does] of [[true, 'again'], [false, 'again'], [false, 'lets go']] as const) {
    const { server, saved, all, waiting, fault } = await aServer()
    all.add([text('old')], third)
    await waiting()
    all.add([text('new')], third)
    all.add([text('beside.txt')], goes)
    const call = await fault(isSaved)
    // Only those that were to come after it in the same file. And they say what they wait for.
    await until('the other file', () => server.held.length > 0)
    expect(states(all)).toEqual(['old refused', 'new next', 'beside.txt going'])
    expect(all.of('TST-1')[1]).toMatchObject({ isHeld: true })
    server.held[0]?.answer()
    await until('the other file to be there', () => states(all)[2] === 'beside.txt attached')
    // Even after the refusal, the next version mustn't pass one that is still queued.
    all.add([text('other')], third)
    expect(all.of('TST-1').at(-1)).toMatchObject({ state: 'next', isHeld: true })
    expect(server.held).toEqual([])
    if (does === 'again') {
      all.again(keyOf(all))
      const again = await waiting()
      expect(again.call).toEqual(call)
      again.answer()
    } else all.takeAway(keyOf(all))
    await until('the new one', () => server.held.some(({ call: { op } }) => attached([{ op }])[0] === 'new'));
    (await waiting()).answer()
    await until('the last one', () => server.held.some(({ call: { op } }) => attached([{ op }])[0] === 'other'));
    (await waiting()).answer()
    await until('the end', () => states(all).every((state) => state.endsWith('attached')))
    expect(saved.filter((name) => name !== 'beside.txt')).toEqual([...(does === 'again' ? ['old'] : []), 'new', 'other'])
  }
})

test('a version by name and one by number wait for each other, whichever came first', async () => {
  const files = [there(5, 'a.txt', 1), there(3, 'a.txt', 1)]
  const named = { bytes: text('A.TXT'), to: goes }
  const numbered = { bytes: text('changed.txt'), to: third }
  for (const [old, next] of [[named, numbered], [numbered, named]] as const) {
    const { all, fault, waiting, saved } = await aServer()
    all.add([old.bytes], old.to, files)
    await waiting()
    all.add([next.bytes], next.to, files)
    all.add([text('a.txt')], { ...goes, file: 5 }, files)
    await fault(false)
    expect(all.of('TST-1')[1]).toMatchObject({ state: 'next', isHeld: true })
    expect(states(all)[2]).toBe('a.txt going');
    (await waiting()).answer()
    all.again(keyOf(all));
    (await waiting()).answer()
    await until('the later version', () => states(all)[1]?.endsWith('going') === true);
    (await waiting()).answer()
    await until('both versions', () => saved.length === 3)
    expect(saved).toEqual(['a.txt', old.bytes.name, next.bytes.name])
  }
})

test('two of the same name are versions of one file, and one that is chosen after a no goes at once', async () => {
  const { saved, all, waiting, fault } = await aServer()
  all.add([text('a.txt'), text('A.TXT'), text('b.txt')], goes)
  await fault(false)
  expect(states(all)).toEqual(['a.txt refused', 'A.TXT next', 'b.txt going']);
  (await waiting()).answer()
  await until('the other file', () => states(all)[2] === 'b.txt attached')
  // What comes while the first one is asked for again isn't held up by a second no.
  all.again(keyOf(all))
  all.add([text('c.txt')], goes)
  await fault(false);
  (await waiting()).answer()
  await until('one more', () => states(all).includes('c.txt attached'))
  all.stop(keyOf(all, 1))
  // Whoever drops it anew has seen that it isn't there.
  all.add([text('a.txt')], goes);
  (await waiting()).answer()
  await until('the end', () => states(all).join() === 'a.txt refused,a.txt attached')
  expect(saved).toEqual(['b.txt', 'c.txt', 'a.txt'])
})

// ---- The page is loaded again ----

const noted = (name: string, more: Partial<Noted> = {}): Noted => ({ name, size: 4, place: 'TST-1', address: '/issue/TST-1', page: 'a page that has gone', ...more })

test('what is on its way or was refused is noted, never with what is in it, until it is attached or let go', async () => {
  const { store, sending, asked } = aStore()
  const all = new OnTheirWay(store)
  all.add([text('a'), text('b')], { ...goes, file: 3 })
  expect(readNotes()).toMatchObject([{ name: 'a', size: 4, place: 'TST-1', address: '/issue/TST-1', file: 3 }, { name: 'b' }])
  expect([...kept.values()].join()).not.toContain('four')
  sending[0]?.done()
  await later()
  expect(readNotes()).toMatchObject([{ name: 'a', sha: 'sha of a' }, { name: 'b' }])
  asked[0]?.yes()
  sending[1]?.no('Broken.')
  await later()
  expect(readNotes()).toMatchObject([{ name: 'b' }])
  all.takeAway(keyOf(all, 1))
  expect(kept.size).toBe(0)
})

test('after a reload it says which ones didn’t get there, until that is read', async () => {
  writeNotes([noted('a'), noted('b', { sha: 'sha of b' }), noted('c', { address: '/issue/TST-1/file/3', file: 3, sha: 'sha of b' })])
  vi.useFakeTimers()
  const all = new OnTheirWay(aStore({ versions: ['sha of b'] }).store)
  const goTo = vi.fn()
  all.saysWhatWasLost(goTo)
  all.saysWhatWasLost(goTo)
  await vi.advanceTimersByTimeAsync(5_000)
  vi.useRealTimers()
  expect(told.mock.calls.map(([{ text: says, note }]) => [says, note])).toEqual([
    ['“a” wasn’t attached.', 'This page was loaded again before it was there. Choose it again.'],
    // The same bytes are on the issue, but not in the file that they were for.
    ['“c” wasn’t attached.', 'This page was loaded again before it was there. Choose it again.'],
  ])
  const [first] = told.mock.calls[0] ?? []
  first?.action?.onPress()
  expect(goTo).toHaveBeenCalledWith('/issue/TST-1')
  expect(readNotes().map(({ name }) => name)).toEqual(['a', 'c'])
  first?.onGone?.()
  expect(readNotes().map(({ name }) => name)).toEqual(['c'])
})

test('after a reload the same bytes count only under the name the issue gives them', async () => {
  const sha = 'sha of b'
  writeNotes([noted('copy.txt', { sha }), noted('folder\\ B ', { sha }), noted('other.txt', { file: 1, sha })])
  vi.useFakeTimers()
  const all = new OnTheirWay(aStore({ versions: [sha] }).store)
  all.saysWhatWasLost(vi.fn())
  await vi.advanceTimersByTimeAsync(5_000)
  vi.useRealTimers()
  expect(told.mock.calls.map(([{ text }]) => text)).toEqual(['“copy.txt” wasn’t attached.'])
  expect(readNotes().map(({ name }) => name)).toEqual(['copy.txt'])
})

test('a note that somebody else wrote does no harm', () => {
  kept.set('nonlinear.files', '{"a":1}')
  expect(readNotes()).toEqual([])
  kept.set('nonlinear.files', JSON.stringify([null, { name: 'a' }, { ...noted('a'), address: 'https://example.com' }, noted('b')]))
  expect(readNotes()).toEqual([noted('b')])
  kept.set('nonlinear.files', 'nothing that can be read')
  expect(readNotes()).toEqual([])
})

test('a draft that isn’t there any more says so by its own words, and its file stays', async () => {
  const { store, sending, asked } = aStore()
  const all = new OnTheirWay(store)
  const taken: string[] = []
  let isThere = true
  const draft = {
    place: 'new-1',
    address: '/new',
    takes: ({ name }: { name: string }) => {
      if (!isThere) throw new Error('The draft that it was for isn’t there any more.')
      taken.push(name)
      return undefined
    },
  }
  all.add([text('a'), text('b')], draft)
  sending[0]?.done()
  await later()
  expect(states(all, 'new-1')).toEqual(['a attached', 'b going'])
  isThere = false
  sending[1]?.done()
  await later()
  expect(all.of('new-1')[1]).toMatchObject({ state: 'refused', why: 'The draft that it was for isn’t there any more.' })
  expect(told.mock.lastCall?.[0]).toMatchObject({ text: '“b” wasn’t attached.', note: 'The draft that it was for isn’t there any more.' })
  expect([taken, asked]).toEqual([['a'], []])
})

// ---- What the store counts, with a real one ----

/** A window on a server of its own. */
async function aWindow(id: string) {
  const server = new Listed([row(id)])
  server.answers['attach'] = () => ({ id: 1, version: 1, name: 'a.png', outside: false })
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  store.start()
  await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
  const sent = () => server.sent.flatMap(({ op }) => (typeof op === 'object' && 'attach' in op ? [op.attach.issue] : []))
  return { server, store, all: new OnTheirWay(store), sent }
}

test('one that was refused holds the window, is said once its page is left, and can be sent again or let go from there', async () => {
  const { server, store, all } = await aWindow('TST-6')
  const send = server.file.send
  server.file.send = () => Promise.reject(new Error('The disk is full.'))
  try {
    const leaves = all.shows('TST-6')
    // Nothing of it ever came to the server, so no call of the store has it.
    all.add([text('a.png')], toIssue('TST-6'))
    await vi.waitFor(() => { expect(states(all, 'TST-6')).toEqual(['a.png refused']) })
    expect(store.leave()).toBe('needs_you')
    // The page says it, and then the list of what isn't saved does.
    expect(store.unshown()).toEqual([])
    leaves()
    expect(store.unshown()).toMatchObject([{ op: { attach: { issue: 'TST-6', name: 'a.png' } }, state: 'refused', says: 'The disk is full.', needsYou: true }])

    // The bytes get there now, and the server says no to the file on this issue.
    server.file.send = send
    server.byHand.add('attach')
    store.unshown()[0]?.again()
    await vi.waitFor(() => { expect(server.held).toHaveLength(1) })
    expect(store.leave()).toBe('saving')
    let read: () => void = () => undefined
    told.mockImplementation(({ onGone }) => {
      read = () => { onGone?.() }
      return () => undefined
    })
    server.held[0]?.refuse(400, 'There is no such issue.')
    await vi.waitFor(() => { expect(states(all, 'TST-6')).toEqual(['a.png refused']) })
    expect(store.leave()).toBe('needs_you')
    // Nobody is on its page, so a message says it at once. Once that is read, the list does.
    expect(told).toHaveBeenCalledWith(expect.objectContaining({ note: 'There is no such issue.' }))
    expect(store.unshown()).toEqual([])
    read()
    expect(store.unshown()).toMatchObject([{ says: 'There is no such issue.' }])

    // Let go, and back: the file is still there to be sent.
    const undo = store.unshown()[0]?.drop()
    expect(states(all, 'TST-6')).toEqual([])
    expect(store.leave()).toBe('done')
    undo?.()
    expect(states(all, 'TST-6')).toEqual(['a.png refused'])
    expect(store.leave()).toBe('needs_you')

    server.byHand.delete('attach')
    all.again(all.of('TST-6')[0]?.key ?? '')
    await vi.waitFor(() => { expect(states(all, 'TST-6')).toEqual(['a.png attached']) })
    await vi.waitFor(() => { expect(store.leave()).toBe('done') })
    expect(store.unsaved()).toEqual([])
  } finally {
    store.close()
  }
})

test('an issue goes to another team while its files are on their way: they are attached to the one that it is now', async () => {
  const { server, store, all, sent } = await aWindow('TST-8')
  try {
    const sends: (() => void)[] = []
    const { send } = server.file
    server.file.send = async (file, how) => {
      await new Promise<void>((resolve) => { sends.push(resolve) })
      return send(file, how)
    }
    all.add([text('a.txt'), text('b.txt')], toIssue('TST-8'))
    server.answers['move_to_team'] = () => {
      server.change('TST-8', null)
      server.change('WEB-1', {})
      return { events: [5], issues: [{ from: 'TST-8', to: 'WEB-1' }] }
    }
    await store.call({ owner: { move_to_team: { ids: ['TST-8'], team: 'WEB', had: {} } } })
    expect(states(all, 'WEB-1')).toEqual(['a.txt going', 'b.txt next'])
    for (let i = 0; i < 2; i++) {
      await vi.waitFor(() => { expect(sends).toHaveLength(i + 1) })
      sends[i]?.()
    }
    await vi.waitFor(() => { expect(states(all, 'WEB-1')).toEqual(['a.txt attached', 'b.txt attached']) })
    expect(sent()).toEqual(['WEB-1', 'WEB-1'])
  } finally {
    store.close()
  }
})

test('one whose answer got lost stands once in what isn’t saved, and is attached once', async () => {
  // Its window can never save anything more, and it was on its way.
  const { server, store, all } = await aWindow('TST-9')
  try {
    server.byHand.add('attach')
    all.shows('TST-9')()
    all.add([text('a.png')], toIssue('TST-9'))
    await vi.waitFor(() => { expect(server.held).toHaveLength(1) })
    told.mockImplementation(({ onGone }) => { onGone?.(); return () => undefined })
    server.isOver = true
    server.cut()
    await vi.waitFor(() => { expect(store.standing().is).toBe('over') })
    await vi.waitFor(() => { expect(states(all, 'TST-9')).toEqual(['a.png refused']) })
    expect(store.unshown()).toMatchObject([{ op: { attach: { issue: 'TST-9', name: 'a.png' } }, state: 'refused', needsYou: true, says: words.overUnsure }])
  } finally {
    store.close()
  }

  // The server has other data by now.
  const other = await aWindow('TST-10')
  try {
    other.server.byHand.add('attach')
    other.all.add([text('b.png')], toIssue('TST-10'))
    await vi.waitFor(() => { expect(other.server.held).toHaveLength(1) })
    other.server.goAway()
    other.server.byHand.delete('attach')
    other.server.comeBack('two', { rows: [row('TST-10')], at: 3 })
    await vi.waitFor(() => { expect(states(other.all, 'TST-10')).toEqual(['b.png refused']) })
    await vi.waitFor(() => { expect(other.store.standing().is).toBe('here') })
    expect(other.store.unshown()).toMatchObject([{ op: { attach: { issue: 'TST-10', name: 'b.png' } }, needsYou: true }])
    const before = other.sent().length
    for (const one of other.store.unshown()) one.again()
    await vi.waitFor(() => { expect(states(other.all, 'TST-10')).toEqual(['b.png attached']) })
    expect(other.sent()).toHaveLength(before + 1)
    expect(other.store.unsaved()).toEqual([])
  } finally {
    other.store.close()
  }
})
