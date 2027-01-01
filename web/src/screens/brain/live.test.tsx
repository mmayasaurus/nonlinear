import type { EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { StoreProvider } from '../../store/hooks.tsx'
import { Listed } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import type { BrainProps } from './brain.tsx'
import { ProjectBrain } from './live.tsx'

const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (start: EffectCallback) => { effects.push(start) },
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
vi.mock('../shell/router.tsx', () => ({ useWords: () => [''] }))
vi.mock('../shell/around.ts', () => ({ useIsBuilt: () => () => false }))
vi.mock('../shell/router.tsx', () => ({ useWords: () => [''] }))
vi.mock('../shell/undoing.tsx', () => ({ useUndoing: () => ({}) }))
vi.mock('./brain.tsx', () => ({ Brain: ({ lines }: BrainProps) => String(lines.length) }))

test('the shared brain asks once for each of 100 pages, even though the store keeps fewer by itself', async () => {
  const project = known.projects[0]
  if (!project) throw new Error('The test needs a project.')
  const server = new Listed([])
  const asked: number[] = []
  server.answers['brain'] = (op) => {
    if (typeof op !== 'object' || !('window' in op) || typeof op.window !== 'object' || !('brain' in op.window)) throw new Error('Expected a page.')
    const id = (op.window.brain.before ?? 101) - 1
    asked.push(id)
    return { lines: [{ id, kind: 'rule', text: 'Take turns.', author: 'owner', at: id, asked: null }], more: id > 1 }
  }
  const store = new Store(server)
  store.start()
  let ends: ReturnType<EffectCallback>[] = []
  try {
    await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
    let shown = ''
    // Stop even if pages keep coming back. Each answer gives the page another draw.
    for (let i = 0; i <= 100; i++) {
      shown = renderToStaticMarkup(
        <StoreProvider store={store} starting={() => null}><ProjectBrain project={project} /></StoreProvider>,
      )
      // React ends the old effects just before starting the new ones.
      for (const end of ends) end?.()
      ends = effects.splice(0).map((start) => start())
      await new Promise((resolve) => setTimeout(resolve))
    }
    expect(asked).toHaveLength(100)
    expect(new Set(asked).size).toBe(100)
    expect(shown).toBe('100')
  } finally {
    for (const end of ends) end?.()
    store.close()
  }
})
