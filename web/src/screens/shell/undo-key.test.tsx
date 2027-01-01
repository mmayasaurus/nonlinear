import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { toast } from '../../parts/toast.tsx'
import { StoreProvider } from '../../store/hooks.tsx'
import { Listed } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import { words } from '../../store/words.ts'
import type { ScreenKeys } from './around.ts'
import { begin } from '../tabs/history.ts'
import { Shell } from './shell.tsx'
import { UndoingProvider, useLastChange, useUndoing, type Undoing } from './undoing.tsx'

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
vi.mock('../../parts/toast.tsx', async (original) => ({
  ...await original<typeof import('../../parts/toast.tsx')>(), toast: vi.fn(),
}))
const address = { path: '/mine', entry: 'one', choices: '', came: 'new' }
vi.mock('./router.tsx', async (original) => ({
  ...await original<typeof import('./router.tsx')>(),
  InTab: ({ children }: { children: ReactNode }) => children,
  Router: ({ children }: { children: ReactNode }) => children,
  useGo: () => ({}),
  useTabs: () => ({ row: begin(address.path), act: vi.fn() }),
  useAddress: () => address,
  readEntry: () => undefined,
}))
// No DOM for Dockview in the server renderer. Show the only tab at the test address.
vi.mock('../../parts/panes/places.tsx', () => ({
  useRoom: () => [undefined, {}],
  Places: ({ children }: { children: (id: number) => ReactNode }) => children(1),
}))
let press: ScreenKeys['act']
vi.mock('../shortcuts/use-shortcuts.ts', () => ({
  useShortcuts: (_where: unknown, act: ScreenKeys['act']) => { press = act },
}))

const history = { window: { can_go_back: { limit: 20 } } } as const

test('⌘Z waits for the history of the backup even when only that read failed', async () => {
  const server = new Listed([])
  const store = new Store(server, { first: 5, longest: 10 })
  const line = { event: 7, by: 'owner', issue: 'TST-1', what: 'issue.priority', can_undo: true, together: 0 }
  server.answers['can_go_back'] = () => ({ lines: [line], looked_to: null })
  const undo = vi.fn(() => ({ events: [], message: 'Taken back.', needs_account: [] }))
  server.answers['undo'] = undo
  let undoing: Undoing | undefined
  function Screen() {
    undoing = useUndoing()
    const { last, none } = useLastChange()
    return last ? String(last.event) : none
  }
  const draw = () => renderToStaticMarkup(
    <StoreProvider store={store} starting={() => null}><UndoingProvider><Screen /></UndoingProvider></StoreProvider>,
  )
  const pressKey = () => undoing?.undoLast()
  store.start()
  try {
    await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
    store.watch(history, { anyIssue: true })
    await vi.waitFor(() => { expect(draw()).toBe('7') })
    server.goAway()
    await vi.waitFor(() => { expect(store.standing().is).toBe('away') })
    server.byHand.add('can_go_back')
    server.comeBack('two', { rows: [], at: 1 })
    await vi.waitFor(() => { expect(server.held[0]?.name).toBe('can_go_back') })
    server.held[0]?.refuse(500, 'Try again.')
    await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
    expect(store.whichData()).toBe(1)
    // Even a key before the next draw must leave the old event alone.
    expect(pressKey()).toBe(true)
    expect(draw()).toBe(words.noAnswerToThis)
    expect(pressKey()).toBe(true)
    expect(undo).not.toHaveBeenCalled()
    // Until the read comes, even a change noted here could have gone back elsewhere.
    if (!undoing) throw new Error('The screen did not open.')
    undoing.noted([6], [])
    expect(draw()).toBe(words.noAnswerToThis)
    expect(pressKey()).toBe(true)
    expect(undo).not.toHaveBeenCalled()
    // Each of those keys asked for itself, and gets no answer either.
    await vi.waitFor(() => { expect(server.held.length).toBeGreaterThan(3) })
    server.answers['can_go_back'] = () => ({ lines: [{ ...line, event: 8 }], looked_to: null })
    server.byHand.clear()
    for (const held of [...server.held]) held.refuse(500, 'Try again.')
    await vi.waitFor(() => { expect(draw()).toBe('8') })
    expect(pressKey()).toBe(true)
    await vi.waitFor(() => { expect(undo).toHaveBeenCalledExactlyOnceWith({ owner: { undo: { event: 8, anyway: null } } }) })
  } finally {
    store.close()
  }
})

test('⌘Z without an Undo message waits for the last change even on a page with no undo key of its own', async () => {
  vi.stubGlobal('window', { location: { pathname: address.path }, matchMedia: () => ({ matches: false }), addEventListener: () => undefined })
  const server = new Listed([])
  server.answers['can_go_back'] = () => ({ lines: [], looked_to: null })
  const undo = vi.fn(() => ({ events: [], message: 'Taken back.', needs_account: [] }))
  server.answers['undo'] = undo
  const store = new Store(server)
  let undoing: Undoing | undefined
  function Screen() {
    undoing = useUndoing()
    return null
  }
  store.start()
  try {
    await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
    store.watch(history, { anyIssue: true })
    await vi.waitFor(() => { expect(store.answered(history).answer).toEqual({ lines: [], looked_to: null }) })
    renderToStaticMarkup(
      <StoreProvider store={store} starting={() => null}>
        <Shell lines={[{ address: '/mine', name: 'My issues', screen: Screen }]} />
      </StoreProvider>,
    )
    if (!undoing) throw new Error('The screen did not open.')
    // The keys rest while somebody is in the guide, and nobody is.
    vi.stubGlobal('document', { activeElement: null, addEventListener: () => undefined, removeEventListener: () => undefined })
    undoing.noted([1], [])
    const answer = Promise.resolve([2])
    undoing.sent(answer)
    expect(press('undo')).toBe(true)
    expect(undo).not.toHaveBeenCalled()
    undoing.noted(await answer, [])
    await vi.waitFor(() => { expect(undo).toHaveBeenCalledWith({ owner: { undo: { event: 2, anyway: null } } }) })
    expect(press('undo')).toBe(true)
    await vi.waitFor(() => { expect(undo).toHaveBeenCalledWith({ owner: { undo: { event: 1, anyway: null } } }) })
  } finally {
    store.close()
    vi.unstubAllGlobals()
  }
})

/** A window with a history that says nothing of an undo yet, as in the moment after it. */
async function withHistory(events: readonly number[]) {
  vi.mocked(toast).mockClear()
  const server = new Listed([])
  const store = new Store(server, { first: 5, longest: 10 })
  server.answers['can_go_back'] = () => ({ lines: events.map((event) => ({ event, by: 'owner', issue: 'TST-1', what: 'issue.priority', can_undo: true, together: 0, step: null })), looked_to: null })
  let undoing: Undoing | undefined
  function Screen() {
    undoing = useUndoing()
    const { last, none } = useLastChange()
    return last ? String(last.event) : none
  }
  const draw = () => renderToStaticMarkup(
    <StoreProvider store={store} starting={() => null}><UndoingProvider><Screen /></UndoingProvider></StoreProvider>,
  )
  store.start()
  await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
  store.watch(history, { anyIssue: true })
  await vi.waitFor(() => { expect(store.answered(history).answer).toBeDefined() })
  draw()
  if (!undoing) throw new Error('The screen did not open.')
  return { server, store, undoing, draw }
}

test('⌘Z takes nothing back while nobody says which change was the last one, and then the right one', async () => {
  const { server, store, undoing } = await withHistory([91])
  try {
    const undo = vi.fn(() => ({ events: [93], message: 'Taken back.', needs_account: [] }))
    server.answers['undo'] = undo
    // The window has read of 91 only. Another one has made 92 since, and the question fails.
    server.byHand.add('can_go_back')
    const asked = async () => {
      await vi.waitFor(() => { expect(server.held.length).toBeGreaterThan(0) })
      return server.held[0]
    }
    expect(undoing.undoLast()).toBe(true)
    ;(await asked())?.refuse(500, 'It broke.')
    await vi.waitFor(() => { expect(toast).toHaveBeenCalledWith(expect.objectContaining({ note: words.lastUnknown })) })
    expect(undo).not.toHaveBeenCalled()
    expect(undoing.undoLast()).toBe(true)
    ;(await asked())?.answer({ lines: [92, 91].map((event) => ({ event, by: 'owner', issue: 'TST-1', what: 'issue.priority', can_undo: true, together: 0, step: null })) as never, looked_to: null })
    await vi.waitFor(() => { expect(undo).toHaveBeenCalledExactlyOnceWith({ owner: { undo: { event: 92, anyway: null } } }) })
  } finally {
    store.close()
  }
})

test('an undo that waits for Nonlinear and is let go took nothing back, so ⌘Z is about that change again', async () => {
  const { server, store, undoing, draw } = await withHistory([22, 21])
  try {
    undoing.noted([21], ['TST-1'])
    undoing.noted([22], ['TST-1'])
    server.byHand.add('undo')
    expect(undoing.undoLast()).toBe(true)
    await vi.waitFor(() => { expect(server.held).toHaveLength(1) })
    expect(draw()).toBe('21')
    server.goAway()
    await vi.waitFor(() => { expect(store.unsaved()[0]?.canDrop).toBe(true) })
    store.unsaved()[0]?.drop()
    await vi.waitFor(() => { expect(draw()).toBe('22') })
  } finally {
    store.close()
  }
})

test('“Do it again” while Nonlinear is away changes nothing, also not what ⌘Z is about', async () => {
  const { server, store, undoing, draw } = await withHistory([32, 31])
  try {
    const undo = vi.fn(() => ({ events: [33], message: 'It is as before.', needs_account: [] }))
    server.answers['undo'] = undo
    expect(draw()).toBe('32')
    undoing.undo(32)
    const again = () => vi.mocked(toast).mock.calls.map(([one]) => one).findLast(({ text }) => text === 'It is as before.')?.action
    await vi.waitFor(() => { expect(again()?.name).toBe('Redo') })
    server.goAway()
    await vi.waitFor(() => { expect(store.notNow()).toBeDefined() })
    again()?.onPress()
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'Couldn’t undo this change.', note: words.notWhileAway }))
    expect(undo).toHaveBeenCalledTimes(1)
    expect(draw()).toBe('31')
  } finally {
    store.close()
  }
})

/** What the last message with these words offers. */
const offered = (text: string) => vi.mocked(toast).mock.calls.map(([one]) => one).findLast((one) => one.text === text)?.action
/** The events of all undos that were sent, one after the other. */
const undos = (server: Listed) => server.sent.flatMap(({ op }) => typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'undo' in op.owner ? [op.owner.undo.event] : [])

test('done again, taken back again by the message, and that let go: ⌘Z is about it still, by its number of now', async () => {
  const { server, store, undoing, draw } = await withHistory([42, 41])
  try {
    undoing.noted([41], ['TST-1'])
    undoing.noted([42], ['TST-1'])
    let event = 42
    server.answers['undo'] = () => ({ events: [++event], message: `Said ${String(event)}`, needs_account: [] })
    undoing.undoLast()
    await vi.waitFor(() => { expect(offered('Said 43')).toBeDefined() })
    offered('Said 43')?.onPress()
    await vi.waitFor(() => { expect(offered('Said 44')).toBeDefined() })
    expect(draw()).toBe('44')
    server.byHand.add('undo')
    offered('Said 44')?.onPress()
    await vi.waitFor(() => { expect(server.held).toHaveLength(1) })
    expect(draw()).toBe('41')
    server.goAway()
    await vi.waitFor(() => { expect(store.unsaved()[0]?.canDrop).toBe(true) })
    store.unsaved()[0]?.drop()
    await vi.waitFor(() => { expect(draw()).toBe('44') })
  } finally {
    store.close()
  }
})

test('an undo that was let go and goes again from “Not saved” isn’t sent a second time by ⌘Z', async () => {
  const { server, store, undoing, draw } = await withHistory([52, 51])
  try {
    undoing.noted([51], ['TST-1'])
    undoing.noted([52], ['TST-1'])
    server.byHand.add('undo')
    undoing.undoLast()
    await vi.waitFor(() => { expect(server.held).toHaveLength(1) })
    server.goAway()
    await vi.waitFor(() => { expect(store.unsaved()[0]?.canDrop).toBe(true) })
    const back = store.unsaved()[0]?.drop()
    await vi.waitFor(() => { expect(draw()).toBe('52') })
    back?.()
    server.comeBack()
    await vi.waitFor(() => { expect(server.held).toHaveLength(1) })
    expect(draw()).toBe('51')
    const before = undos(server).length
    undoing.undoLast()
    await vi.waitFor(() => { expect(undos(server)).toHaveLength(before + 1) })
    expect(undos(server).at(-1)).toBe(51)
  } finally {
    store.close()
  }
})

test.each([[500, '62'], [400, '61']])('after an answer of %i to an undo ⌘Z is about %s: a fault says nothing about the change, a no does', async (status, last) => {
  const { server, store, undoing, draw } = await withHistory([62, 61])
  try {
    undoing.noted([61], ['TST-1'])
    undoing.noted([62], ['TST-1'])
    server.byHand.add('undo')
    undoing.undoLast()
    await vi.waitFor(() => { expect(server.held).toHaveLength(1) })
    server.held[0]?.refuse(status, 'Not now.')
    await vi.waitFor(() => { expect(toast).toHaveBeenCalledWith(expect.objectContaining({ note: 'Not now.' })) })
    expect(draw()).toBe(last)
  } finally {
    store.close()
  }
})
