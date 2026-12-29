import type { EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useKeptPage } from './keeping.ts'
import { asTab, beside, bringUp, readPage, saves } from './layout.ts'

// Hold effects back so a change can arrive before the first `useEffect` flushes.
const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (start: EffectCallback) => { effects.push(start) },
  useLayoutEffect: (start: EffectCallback) => { start() },
  useEffectEvent: (act: unknown) => act,
}))

afterEach(() => {
  effects.length = 0
})

const three = [bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'below', of: [2] })].reduce((page, one) => one(page), readPage(null).page)

test('a change called before the first effect flush is kept on top of the initial page', () => {
  const kept: JsonValue[] = []
  const aside: JsonValue[] = []
  let change: ReturnType<typeof useKeptPage>['change'] | undefined
  function Host() {
    const state = useKeptPage({
      page: saves(three),
      onKeep: (value) => { kept.push(value) },
      onSetAside: (value) => { aside.push(value) },
    })
    change = state.change
    return null
  }
  renderToStaticMarkup(<Host />)
  // Before `useEffect` has run at all, a caller invokes `change`.
  change?.(asTab(7))
  expect(kept).toHaveLength(1)
  expect(readPage(kept[0]).page.tabs).toEqual([1, 2, 3, 7])
  expect(aside).toEqual([])
  // Flushing the initial effect afterwards must not overwrite or duplicate anything.
  for (const start of effects) start()
  expect(kept).toHaveLength(1)
})

test('an early change on a broken initial page still sets the broken value aside', () => {
  const kept: JsonValue[] = []
  const aside: JsonValue[] = []
  let change: ReturnType<typeof useKeptPage>['change'] | undefined
  function Host() {
    const state = useKeptPage({
      page: 'scrambled',
      onKeep: (value) => { kept.push(value) },
      onSetAside: (value) => { aside.push(value) },
    })
    change = state.change
    return null
  }
  renderToStaticMarkup(<Host />)
  change?.(bringUp(4, null))
  expect(aside).toEqual(['scrambled'])
  expect(kept).toHaveLength(1)
  expect(readPage(kept[0]).page.tabs).toEqual([4])
})
