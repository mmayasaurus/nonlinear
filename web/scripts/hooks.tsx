import type { DependencyList, EffectCallback, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { vi } from 'vitest'

// A test can attach refs or change what is shown before running the effects.
const states: unknown[] = []
const refs: { current: unknown }[] = []
const memos: { value: unknown; deps: DependencyList | undefined }[] = []
const effects: { deps: DependencyList | undefined; cleanup: (() => void) | undefined }[] = []
const layoutEffects: { deps: DependencyList | undefined; cleanup: (() => void) | undefined }[] = []
const queuedEffects: (() => void)[] = []
const queuedLayouts: (() => void)[] = []
const effectEvents: { current: (...args: never[]) => unknown }[] = []
let indices = { state: 0, ref: 0, memo: 0, effect: 0, layout: 0, event: 0 }
let isDrawing = false
let changes = 0
let rerender: (() => void) | undefined

const depsChanged = (before: DependencyList | undefined, now: DependencyList | undefined) =>
  before === undefined || now === undefined || before.length !== now.length || now.some((one, i) => !Object.is(one, before[i]))

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useState: (init: unknown) => {
    const i = indices.state++
    if (!(i in states)) states[i] = typeof init === 'function' ? (init as () => unknown)() : init
    return [
      states[i],
      (next: unknown) => {
        const value = typeof next === 'function' ? (next as (prev: unknown) => unknown)(states[i]) : next
        if (!Object.is(states[i], value)) {
          states[i] = value
          if (isDrawing) changes++
          else rerender?.()
        }
      },
    ]
  },
  useRef: (init: unknown) => {
    const i = indices.ref++
    if (!(i in refs)) refs[i] = { current: init }
    return refs[i]
  },
  useMemo: (make: () => unknown, deps?: DependencyList) => {
    const i = indices.memo++
    const prev = memos[i]
    const slot = !prev || depsChanged(prev.deps, deps) ? (memos[i] = { value: make(), deps }) : prev
    return slot.value
  },
  useEffect: (start: EffectCallback, deps?: DependencyList) => {
    const i = indices.effect++
    const prev = effects[i]
    if (!prev || depsChanged(prev.deps, deps)) {
      const slot = prev ?? { deps, cleanup: undefined }
      slot.deps = deps
      effects[i] = slot
      queuedEffects.push(() => {
        slot.cleanup?.()
        slot.cleanup = start() ?? undefined
      })
    }
  },
  useLayoutEffect: (start: EffectCallback, deps?: DependencyList) => {
    const i = indices.layout++
    const prev = layoutEffects[i]
    if (!prev || depsChanged(prev.deps, deps)) {
      const slot = prev ?? { deps, cleanup: undefined }
      slot.deps = deps
      layoutEffects[i] = slot
      queuedLayouts.push(() => {
        slot.cleanup?.()
        slot.cleanup = start() ?? undefined
      })
    }
  },
  useEffectEvent: (act: (...args: never[]) => unknown) => {
    const i = indices.event++
    const slot = effectEvents[i]
    if (slot) {
      slot.current = act
    } else {
      effectEvents[i] = { current: act }
    }
    return (...args: never[]) => effectEvents[i]?.current(...args)
  },
}))

export function resetHooks() {
  for (const slot of [...layoutEffects, ...effects]) slot.cleanup?.()
  states.length = 0
  refs.length = 0
  memos.length = 0
  effects.length = 0
  layoutEffects.length = 0
  queuedEffects.length = 0
  queuedLayouts.length = 0
  effectEvents.length = 0
  rerender = undefined
}

export function renderHooks<T>(make: () => T, drawAgain?: () => void): T {
  let out!: T
  function Host() {
    out = make()
    return null
  }
  draw(<Host />, drawAgain)
  return out
}

function draw(element: ReactNode, drawAgain?: () => void) {
  rerender = drawAgain
  let html: string
  let before: number
  do {
    before = changes
    isDrawing = true
    indices = { state: 0, ref: 0, memo: 0, effect: 0, layout: 0, event: 0 }
    try {
      html = renderToStaticMarkup(element)
    } finally {
      isDrawing = false
    }
  } while (changes !== before)
  return html
}

// Static renders only need the kind of effect that the test is watching.
export function renderWithHooks(element: ReactNode, flush: () => void, drawAgain?: () => void) {
  queuedLayouts.length = 0
  queuedEffects.length = 0
  const html = draw(element, drawAgain)
  flush()
  return html
}

export function runLayouts() {
  for (const run of queuedLayouts.splice(0)) run()
}

export function runEffects() {
  for (const run of queuedEffects.splice(0)) run()
}
