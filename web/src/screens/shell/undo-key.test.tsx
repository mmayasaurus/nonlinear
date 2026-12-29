import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { toast } from '../../parts/toast.tsx'
import { StoreProvider } from '../../store/hooks.tsx'
import { Listed } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import { words } from '../../store/words.ts'
import type { ScreenKeys } from './around.ts'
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
  Router: ({ children }: { children: ReactNode }) => children,
  useGo: () => ({}),
  useAddress: () => address,
  readEntry: () => undefined,
}))
let press: ScreenKeys['act']
vi.mock('../shortcuts/use-shortcuts.ts', () => ({
  useShortcuts: (_where: unknown, act: ScreenKeys['act']) => { press = act },
}))

const history = { window: { history: { issue: null, before: null, limit: 20, by: 'owner' } } } as const

test('⌘Z waits for the history of the backup even when only that read failed', async () => {
  const server = new Listed([])
  const store = new Store(server, { first: 5, longest: 10 })
  const line = { event: 7, by: 'owner', issue: 'TST-1', what: 'issue.priority', can_undo: true, together: 0 }
  server.answers['history'] = () => [line]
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
    server.byHand.add('history')
    server.comeBack('two', { rows: [], at: 1 })
    await vi.waitFor(() => { expect(server.held[0]?.name).toBe('history') })
    server.held[0]?.refuse(500, 'Try again.')
    await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
    expect(store.whichData()).toBe(1)
    // Even a key before the next draw must leave the old event alone.
    expect(pressKey()).toBe(true)
    expect(draw()).toBe(words.noAnswerToThis)
    expect(pressKey()).toBe(true)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ note: words.noAnswerToThis }))
    // Until the read comes, even a change noted here could have gone back elsewhere.
    if (!undoing) throw new Error('The screen did not open.')
    undoing.noted([6], [])
    expect(draw()).toBe(words.noAnswerToThis)
    expect(pressKey()).toBe(true)
    expect(undo).not.toHaveBeenCalled()
    await vi.waitFor(() => { expect(server.held[0]?.name).toBe('history') })
    server.held[0]?.answer([{ ...line, event: 8 }])
    await vi.waitFor(() => { expect(draw()).toBe('8') })
    expect(pressKey()).toBe(true)
    await vi.waitFor(() => { expect(undo).toHaveBeenCalledExactlyOnceWith({ owner: { undo: { event: 8, anyway: null } } }) })
  } finally {
    store.close()
  }
})

test('⌘Z without an Undo message waits for the last change even on a page with no undo key of its own', async () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), addEventListener: () => undefined })
  const server = new Listed([])
  server.answers['history'] = () => []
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
    await vi.waitFor(() => { expect(store.answered(history).answer).toEqual([]) })
    renderToStaticMarkup(
      <StoreProvider store={store} starting={() => null}>
        <Shell lines={[{ address: '/mine', name: 'My issues', screen: Screen }]} />
      </StoreProvider>,
    )
    if (!undoing) throw new Error('The screen did not open.')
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
