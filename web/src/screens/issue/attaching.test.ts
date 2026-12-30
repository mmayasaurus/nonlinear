import { expect, test, vi } from 'vitest'
import { Listed, row } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import { words } from '../../store/words.ts'
import { MOST } from '../files/kinds.ts'
import { attaching, goingOf } from './attaching.ts'

/** A store whose uploads end when the test says so. */
function madeUp() {
  const ends: { name: string; until: AbortSignal; yes: () => void; no: (says: string) => void }[] = []
  const attached: string[] = []
  const store = {
    ...asItIs,
    unsaved: () => [],
    keepsBeside: () => ({ key: -1, is: () => undefined }),
    sendFile: (file: File, { until, onProgress }: { until: AbortSignal; onProgress: (part: number) => void }) =>
      new Promise((kept, broken) => {
        onProgress(0.5)
        until.addEventListener('abort', () => { broken(new Error('Stopped')) })
        ends.push({ name: file.name, until, yes: () => { kept({ sha: `sha of ${file.name}` }) }, no: (says) => { broken(new Error(says)) } })
      }),
    send: ({ attach }: { attach: { name: string } }) => {
      attached.push(attach.name)
      return { key: attached.length, answer: Promise.resolve({ id: attached.length, version: 1, name: attach.name, outside: false }) }
    },
  }
  return { store: store as unknown as Store, ends, attached }
}
const file = (name: string) => new File(['four'], name)
const turn = () => new Promise((done) => setTimeout(done))
const asItIs = { calledNow: (id: string) => id }
const states = (issue: string, store: Pick<Store, 'calledNow'> = asItIs) => goingOf(store, issue).map(({ name, state }) => `${name} ${state}`)

test('files go one after the other, in the order in which they were chosen', async () => {
  const { store, ends, attached } = madeUp()
  const { onAttach } = attaching(store, 'TST-1', [])
  onAttach([file('a.txt'), file('b.txt')])
  expect(states('TST-1')).toEqual(['a.txt going', 'b.txt next'])
  expect(goingOf(asItIs, 'TST-1')[0]).toMatchObject({ sent: 2, size: 4 })
  ends[0]?.yes()
  await turn()
  expect(states('TST-1')).toEqual(['a.txt attached', 'b.txt going'])
  ends[1]?.yes()
  await turn()
  expect(attached).toEqual(['a.txt', 'b.txt'])
  expect(goingOf(asItIs, 'TST-2')).toEqual([])
})

test('one that is stopped is never put on the issue, and the next one goes', async () => {
  const { store, ends, attached } = madeUp()
  const { onAttach, onStop, onStopAll } = attaching(store, 'TST-3', [])
  onAttach([file('a.txt'), file('b.txt'), file('c.txt')])
  onStop(goingOf(asItIs, 'TST-3')[0]?.key ?? '')
  await turn()
  expect(ends[0]?.until.aborted).toBe(true)
  expect(states('TST-3')).toEqual(['a.txt stopped', 'b.txt going', 'c.txt next'])
  onStopAll()
  await turn()
  expect(states('TST-3')).toEqual(['a.txt stopped', 'b.txt stopped', 'c.txt stopped'])
  expect(attached).toEqual([])
})

test('one that was refused says why, stays when the next ones come, and can be sent again', async () => {
  const { store, ends, attached } = madeUp()
  const { onAttach, onAgain, onTakeAway } = attaching(store, 'TST-4', [])
  onAttach([file('a.txt')])
  ends[0]?.no('The disk is full.')
  await turn()
  expect(goingOf(asItIs, 'TST-4')).toMatchObject([{ state: 'refused', why: 'The disk is full.' }])
  onAttach([file('b.txt')])
  ends[1]?.yes()
  await turn()
  expect(states('TST-4')).toEqual(['a.txt refused', 'b.txt attached'])
  onAgain(goingOf(asItIs, 'TST-4')[0]?.key ?? '')
  ends[2]?.yes()
  await turn()
  expect(attached).toEqual(['b.txt', 'a.txt'])
  onTakeAway(goingOf(asItIs, 'TST-4')[0]?.key ?? '')
  expect(states('TST-4')).toEqual(['b.txt attached'])
})

test('what is too big isn’t sent, and a name that is there already says which version it becomes', () => {
  const { store, ends } = madeUp()
  const there = [{ id: 1, name: 'a.txt', outside: false, versions: [{ version: 2, sha: '', size: 1, author: 'owner', author_is_person: false, at: 0 }] }]
  const big = file('big.mov')
  Object.defineProperty(big, 'size', { value: MOST + 1 })
  attaching(store, 'TST-5', there).onAttach([big, file('x.txt'), file('a.txt'), file('a.txt')])
  expect(goingOf(asItIs, 'TST-5').map((one) => (one.state === 'next' ? one.version : one.state))).toEqual(['too_big', 'going', 3, 4])
  expect(ends).toHaveLength(1)
})

test('one that was refused holds the window, is said once its page is left, and can be sent again or let go from there', async () => {
  const server = new Listed([row('TST-6')])
  server.answers['attach'] = () => ({ id: 1, version: 1, name: 'a.png', outside: false })
  const send = server.file.send
  server.file.send = () => Promise.reject(new Error('The disk is full.'))
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  store.start()
  try {
    await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
    // Nothing of it ever came to the server, so no call of the store has it.
    attaching(store, 'TST-6', []).onAttach([file('a.png')])
    await vi.waitFor(() => { expect(states('TST-6')).toEqual(['a.png refused']) })
    expect(store.leave()).toBe('needs_you')
    expect(store.unshown()).toMatchObject([{ op: { attach: { issue: 'TST-6', name: 'a.png' } }, state: 'refused', says: 'The disk is full.', needsYou: true }])

    // The bytes get there now, and the server says no to the file on this issue.
    server.file.send = send
    server.byHand.add('attach')
    store.unshown()[0]?.again()
    await vi.waitFor(() => { expect(server.held).toHaveLength(1) })
    expect(store.leave()).toBe('saving')
    server.held[0]?.refuse(400, 'There is no such issue.')
    await vi.waitFor(() => { expect(states('TST-6')).toEqual(['a.png refused']) })
    expect(store.leave()).toBe('needs_you')
    expect(store.unshown()).toMatchObject([{ says: 'There is no such issue.' }])

    // Let go, and back: the file is still there to be sent.
    const undo = store.unshown()[0]?.drop()
    expect(states('TST-6')).toEqual([])
    expect(store.leave()).toBe('done')
    undo?.()
    expect(states('TST-6')).toEqual(['a.png refused'])
    expect(store.leave()).toBe('needs_you')

    server.byHand.delete('attach')
    attaching(store, 'TST-6', []).onAgain(goingOf(asItIs, 'TST-6')[0]?.key ?? '')
    await vi.waitFor(() => { expect(states('TST-6')).toEqual(['a.png attached']) })
    await vi.waitFor(() => { expect(store.leave()).toBe('done') })
    expect(store.unsaved()).toEqual([])
  } finally {
    store.close()
  }
})

test('one that was refused and is taken away on the page doesn’t hold the window any more', async () => {
  const server = new Listed([row('TST-7')])
  server.file.send = () => Promise.reject(new Error('The disk is full.'))
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  store.start()
  try {
    await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
    const { onAttach, onTakeAway } = attaching(store, 'TST-7', [])
    onAttach([file('a.png')])
    await vi.waitFor(() => { expect(store.leave()).toBe('needs_you') })
    onTakeAway(goingOf(asItIs, 'TST-7')[0]?.key ?? '')
    expect(store.leave()).toBe('done')
  } finally {
    store.close()
  }
})

/** A window on a server of its own. */
async function window(id: string) {
  const server = new Listed([row(id)])
  server.answers['attach'] = () => ({ id: 1, version: 1, name: 'a.png', outside: false })
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  store.start()
  await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
  const attached = () => server.sent.flatMap(({ op }) => (typeof op === 'object' && 'attach' in op ? [op.attach.issue] : []))
  return { server, store, attached }
}

test('an issue goes to another team while its files are on their way: they stay with it, and can be stopped', async () => {
  const { server, store, attached } = await window('TST-8')
  try {
    const sends: (() => void)[] = []
    const { send } = server.file
    server.file.send = async (file, how) => {
      await new Promise<void>((resolve, broken) => {
        sends.push(resolve)
        how?.until?.addEventListener('abort', () => { broken(new Error('Stopped')) })
      })
      return send(file, how)
    }
    attaching(store, 'TST-8', []).onAttach([file('a.txt'), file('b.txt'), file('c.txt')])
    server.answers['move_to_team'] = () => {
      server.change('TST-8', null)
      server.change('WEB-1', {})
      return { events: [5], issues: [{ from: 'TST-8', to: 'WEB-1' }] }
    }
    await store.call({ owner: { move_to_team: { ids: ['TST-8'], team: 'WEB', had: {} } } })
    expect(store.calledNow('TST-8')).toBe('WEB-1')
    expect(states('WEB-1', store)).toEqual(['a.txt going', 'b.txt next', 'c.txt next'])

    const now = attaching(store, 'WEB-1', [])
    now.onStop(goingOf(store, 'WEB-1')[1]?.key ?? '')
    expect(states('WEB-1', store)).toEqual(['a.txt going', 'b.txt stopped', 'c.txt next'])
    // One more of the same name is the version after the one that is on its way, and waits for it.
    now.onAttach([file('a.txt')])
    expect(goingOf(store, 'WEB-1').at(-1)).toMatchObject({ name: 'a.txt', state: 'next', version: 2 })
    expect(sends).toHaveLength(1)
    for (let i = 0; i < 3; i++) {
      await vi.waitFor(() => { expect(sends).toHaveLength(i + 1) })
      sends[i]?.()
    }
    await vi.waitFor(() => { expect(states('WEB-1', store)).toEqual(['a.txt attached', 'c.txt attached', 'a.txt attached']) })
    expect(attached()).toEqual(['WEB-1', 'WEB-1', 'WEB-1'])
  } finally {
    store.close()
  }
})

test('one whose answer got lost stands once in what isn’t saved, and is attached once', async () => {
  // Its window can never save anything more, and it was on its way.
  const { server, store } = await window('TST-9')
  try {
    server.byHand.add('attach')
    attaching(store, 'TST-9', []).onAttach([file('a.png')])
    await vi.waitFor(() => { expect(server.held).toHaveLength(1) })
    server.isOver = true
    server.cut()
    await vi.waitFor(() => { expect(store.standing().is).toBe('over') })
    await vi.waitFor(() => { expect(states('TST-9', store)).toEqual(['a.png refused']) })
    expect(store.unshown()).toMatchObject([{ op: { attach: { issue: 'TST-9', name: 'a.png' } }, state: 'refused', needsYou: true, says: words.overUnsure }])
  } finally {
    store.close()
  }

  // The server has other data by now.
  const other = await window('TST-10')
  try {
    other.server.byHand.add('attach')
    attaching(other.store, 'TST-10', []).onAttach([file('b.png')])
    await vi.waitFor(() => { expect(other.server.held).toHaveLength(1) })
    other.server.goAway()
    other.server.byHand.delete('attach')
    other.server.comeBack('two', { rows: [row('TST-10')], at: 3 })
    await vi.waitFor(() => { expect(states('TST-10', other.store)).toEqual(['b.png refused']) })
    await vi.waitFor(() => { expect(other.store.standing().is).toBe('here') })
    expect(other.store.unshown()).toMatchObject([{ op: { attach: { issue: 'TST-10', name: 'b.png' } }, needsYou: true }])
    const before = other.attached().length
    for (const one of other.store.unshown()) one.again()
    await vi.waitFor(() => { expect(states('TST-10', other.store)).toEqual(['b.png attached']) })
    expect(other.attached()).toHaveLength(before + 1)
    expect(other.store.unsaved()).toEqual([])
  } finally {
    other.store.close()
  }
})
