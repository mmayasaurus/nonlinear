import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { StoreProvider } from '../../store/hooks.tsx'
import { Listed } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import type { ScreenKeys } from './around.ts'
import { Shell } from './shell.tsx'
import { useUndoing, type Undoing } from './undoing.tsx'

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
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

test('⌘Z without an Undo message waits for the last change even on a page with no undo key of its own', async () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), addEventListener: () => undefined })
  const server = new Listed([])
  const undo = vi.fn(() => ({ events: [], message: 'Taken back.' }))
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
