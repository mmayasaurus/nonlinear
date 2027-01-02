import type { EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useKeptPage } from './keeping.ts'
import { asTab, beside, bringUp, closeTab, readPage, saves } from '../../parts/panes/layout.ts'

// Hold effects back so a change can arrive before the first `useEffect` flushes.
const effects: EffectCallback[] = []
let persisted: { states: unknown[]; refs: { current: unknown }[]; cursor: { state: number; ref: number } } | undefined
vi.mock('react', async (original) => {
  const actual = await original<typeof import('react')>()
  return {
    ...actual,
    useState: <T,>(initial: T | (() => T)) => {
      if (!persisted) return actual.useState(initial)
      const i = persisted.cursor.state++
      if (!(i in persisted.states)) persisted.states[i] = typeof initial === 'function' ? (initial as () => T)() : initial
      return [persisted.states[i] as T, (next: T) => { if (persisted) persisted.states[i] = next }] as const
    },
    useRef: <T,>(initial: T) => {
      if (!persisted) return actual.useRef(initial)
      const i = persisted.cursor.ref++
      if (!(i in persisted.refs)) persisted.refs[i] = { current: initial }
      return persisted.refs[i] as { current: T }
    },
    useEffect: (start: EffectCallback) => { effects.push(start) },
    useLayoutEffect: (start: EffectCallback) => { start() },
    useEffectEvent: (act: unknown) => act,
  }
})

afterEach(() => {
  effects.length = 0
  persisted = undefined
  vi.restoreAllMocks()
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

test('useKeptPage holds a change while isWaiting is true, and starts the ten seconds once isWaiting turns false', () => {
  let clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  persisted = { states: [], refs: [], cursor: { state: 0, ref: 0 } }
  const kept: JsonValue[] = []
  let page: JsonValue = saves(three)
  let isWaiting = false
  let change: ReturnType<typeof useKeptPage>['change'] | undefined
  function Host() {
    if (persisted) persisted.cursor = { state: 0, ref: 0 }
    const state = useKeptPage({
      page,
      isWaiting,
      onKeep: (value) => {
        kept.push(value)
        page = value
      },
      onSetAside: () => undefined,
    })
    change = state.change
    return null
  }
  const flush = () => {
    renderToStaticMarkup(<Host />)
    for (const start of effects.splice(0)) start()
  }
  flush()
  isWaiting = true
  change?.(asTab(7))
  flush()
  // Eleven seconds pass while the save is still waiting, then it finishes with the same `page` object.
  clock += 11_000
  isWaiting = false
  flush()
  // Another window overwrites right after: tab 7 is replayed.
  page = saves({ ...closeTab(3)(three), last: ['from-other-window'] })
  flush()
  expect(readPage(kept.at(-1)).page.tabs).toEqual([1, 2, 7])
  // Once that replay is saved and eleven more seconds pass, it expires.
  flush()
  clock += 11_000
  page = saves({ ...three, last: ['later-other-window'] })
  const countBefore = kept.length
  flush()
  expect(kept).toHaveLength(countBefore)
})
