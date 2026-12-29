import { expect, test, vi } from 'vitest'
import { Listed, row } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import { MOST } from '../files/kinds.ts'
import { attaching, goingOf } from './attaching.ts'

/** A store whose uploads end when the test says so. */
function madeUp() {
  const ends: { name: string; until: AbortSignal; yes: () => void; no: (says: string) => void }[] = []
  const attached: string[] = []
  const store = {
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
const states = (issue: string) => goingOf(issue).map(({ name, state }) => `${name} ${state}`)

test('files go one after the other, in the order in which they were chosen', async () => {
  const { store, ends, attached } = madeUp()
  const { onAttach } = attaching(store, 'TST-1', [])
  onAttach([file('a.txt'), file('b.txt')])
  expect(states('TST-1')).toEqual(['a.txt going', 'b.txt next'])
  expect(goingOf('TST-1')[0]).toMatchObject({ sent: 2, size: 4 })
  ends[0]?.yes()
  await turn()
  expect(states('TST-1')).toEqual(['a.txt attached', 'b.txt going'])
  ends[1]?.yes()
  await turn()
  expect(attached).toEqual(['a.txt', 'b.txt'])
  expect(goingOf('TST-2')).toEqual([])
})

test('one that is stopped is never put on the issue, and the next one goes', async () => {
  const { store, ends, attached } = madeUp()
  const { onAttach, onStop, onStopAll } = attaching(store, 'TST-3', [])
  onAttach([file('a.txt'), file('b.txt'), file('c.txt')])
  onStop(goingOf('TST-3')[0]?.key ?? '')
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
  expect(goingOf('TST-4')).toMatchObject([{ state: 'refused', why: 'The disk is full.' }])
  onAttach([file('b.txt')])
  ends[1]?.yes()
  await turn()
  expect(states('TST-4')).toEqual(['a.txt refused', 'b.txt attached'])
  onAgain(goingOf('TST-4')[0]?.key ?? '')
  ends[2]?.yes()
  await turn()
  expect(attached).toEqual(['b.txt', 'a.txt'])
  onTakeAway(goingOf('TST-4')[0]?.key ?? '')
  expect(states('TST-4')).toEqual(['b.txt attached'])
})

test('what is too big isn’t sent, and a name that is there already says which version it becomes', () => {
  const { store, ends } = madeUp()
  const there = [{ id: 1, name: 'a.txt', outside: false, versions: [{ version: 2, sha: '', size: 1, author: 'owner', at: 0 }] }]
  const big = file('big.mov')
  Object.defineProperty(big, 'size', { value: MOST + 1 })
  attaching(store, 'TST-5', there).onAttach([big, file('x.txt'), file('a.txt'), file('a.txt')])
  expect(goingOf('TST-5').map((one) => (one.state === 'next' ? one.version : one.state))).toEqual(['too_big', 'going', 3, 4])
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
    attaching(store, 'TST-6', []).onAgain(goingOf('TST-6')[0]?.key ?? '')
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
    onTakeAway(goingOf('TST-7')[0]?.key ?? '')
    expect(store.leave()).toBe('done')
  } finally {
    store.close()
  }
})
