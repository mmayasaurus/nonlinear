import type { DependencyList, EffectCallback, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { TakeBackProps } from '../screens/crew/take-back.tsx'
import type { WhoIsThereProps } from '../screens/crew/who-is-there.tsx'
import { members } from './there-samples.ts'

// Minimal stateful React hook harness for testing ThereGallery's rollback preview flow in Node.
const listeners = new Map<string, Set<(event: Event) => void>>()
let hash = '#who'
const fakeWindow = {
  location: {
    search: '',
    get hash() { return hash },
    set hash(value: string) { hash = value.startsWith('#') ? value : `#${value}` },
  },
  addEventListener(type: string, fn: (event: Event) => void) {
    const set = listeners.get(type) ?? new Set()
    set.add(fn)
    listeners.set(type, set)
  },
  removeEventListener(type: string, fn: (event: Event) => void) {
    listeners.get(type)?.delete(fn)
  },
  dispatchEvent(event: Event) {
    for (const fn of listeners.get(event.type) ?? []) fn(event)
    return true
  },
}
Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true })

type StateSlot = { kind: 'state'; value: unknown }
type RefSlot = { kind: 'ref'; ref: { current: unknown } }
type MemoSlot = { kind: 'memo'; value: unknown; deps: DependencyList | undefined }
type EffectSlot = { kind: 'effect'; deps: DependencyList | undefined; cleanup: (() => void) | undefined }
type Slot = StateSlot | RefSlot | MemoSlot | EffectSlot

let slots: Slot[] = []
let cursor = 0
let pendingEffects: (() => void)[] = []

function sameDeps(a: DependencyList | undefined, b: DependencyList | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false
  return a.every((one, i) => Object.is(one, b[i]))
}

vi.mock('react', async (original) => {
  const actual = await original<typeof import('react')>()
  return {
    ...actual,
    useState<T>(initial: T | (() => T)) {
      const i = cursor++
      let slot = slots[i] as StateSlot | undefined
      if (!slot) {
        slot = { kind: 'state', value: typeof initial === 'function' ? (initial as () => T)() : initial }
        slots[i] = slot
      }
      const set = (next: T | ((prev: T) => T)) => {
        slot.value = typeof next === 'function' ? (next as (prev: T) => T)(slot.value as T) : next
      }
      return [slot.value as T, set] as const
    },
    useRef(initial: unknown) {
      const i = cursor++
      let slot = slots[i] as RefSlot | undefined
      if (!slot) {
        slot = { kind: 'ref', ref: { current: initial } }
        slots[i] = slot
      }
      return slot.ref
    },
    useMemo<T>(make: () => T, deps: DependencyList | undefined) {
      const i = cursor++
      const prev = slots[i] as MemoSlot | undefined
      if (prev && sameDeps(prev.deps, deps)) return prev.value as T
      const value = make()
      slots[i] = { kind: 'memo', value, deps }
      return value
    },
    useEffect(effect: EffectCallback, deps?: DependencyList) {
      const i = cursor++
      const prev = slots[i] as EffectSlot | undefined
      if (!prev || !sameDeps(prev.deps, deps)) {
        pendingEffects.push(() => {
          prev?.cleanup?.()
          const cleanup = effect()
          slots[i] = { kind: 'effect', deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined }
        })
      }
    },
    useEffectEvent<T extends (...args: never[]) => unknown>(fn: T) {
      const i = cursor++
      let slot = slots[i] as RefSlot | undefined
      if (!slot) {
        slot = { kind: 'ref', ref: { current: fn } }
        slots[i] = slot
      } else {
        slot.ref.current = fn
      }
      return ((...args: Parameters<T>) => (slot.ref.current as T)(...args)) as T
    },
    useSyncExternalStore<T>(_sub: (onChange: () => void) => () => void, snap: () => T) {
      return snap()
    },
  }
})

vi.mock('../theme/look.ts', async (original) => ({ ...await original<typeof import('../theme/look.ts')>(), useLook: () => undefined }))
vi.mock('../parts/link.tsx', () => ({
  LinksProvider({ children }: { children: ReactNode }) { return <>{children}</> },
  TextLink() { return null },
}))
vi.mock('../parts/toast.tsx', () => ({ toast: () => undefined, Toasts: () => null }))

let latestWho: WhoIsThereProps | null = null
let latestTakeBack: TakeBackProps | null = null

vi.mock('../screens/crew/crew-page.tsx', () => ({ lineOrNext: () => () => null }))
vi.mock('../screens/crew/who-is-there.tsx', () => ({
  WhoIsThere(props: WhoIsThereProps) {
    latestWho = props
    return null
  },
}))
vi.mock('../screens/crew/take-back.tsx', () => ({
  TakeBack(props: TakeBackProps) {
    latestTakeBack = props
    return null
  },
}))

const { ThereGallery } = await import('./who-is-there.tsx')

function draw() {
  cursor = 0
  pendingEffects = []
  latestTakeBack = null
  renderToStaticMarkup(<ThereGallery />)
  for (const run of pendingEffects.splice(0)) run()
}

function meanwhile(what: string) {
  fakeWindow.dispatchEvent(new CustomEvent('gallery-do', { detail: what }))
  draw()
}

const agentA = members.find(({ crew }) => crew.id === 1)?.crew
if (!agentA) throw new Error('missing agent-a in sample crew')

beforeEach(() => {
  vi.useFakeTimers()
  slots = []
  cursor = 0
  pendingEffects = []
  listeners.clear()
  latestWho = null
  latestTakeBack = null
  hash = '#who'
})

afterEach(() => {
  for (const slot of slots) if (slot.kind === 'effect') slot.cleanup?.()
  vi.useRealTimers()
})

test('changes removed while a rollback preview is pending are not brought back when it resolves', async () => {
  draw()
  meanwhile('holds')
  latestWho?.onTakeBack(agentA)
  draw()
  expect(latestTakeBack?.all).toBeUndefined()

  // While the preview request is still in flight, a change drops out of the list.
  await vi.advanceTimersByTimeAsync(100)
  meanwhile('changes-more')
  meanwhile('answers')
  await Promise.resolve()
  await Promise.resolve()
  draw()

  expect(latestTakeBack?.all?.back).toHaveLength(4)
})

test('an older rollback preview response is discarded once a newer time was requested', async () => {
  draw()
  meanwhile('holds')
  latestWho?.onTakeBack(agentA)
  draw()
  const firstSince = latestTakeBack?.since ?? 0

  // Request 1 hits the hold queue after 60ms.
  await vi.advanceTimersByTimeAsync(60)
  // User picks another time while request 1 is still pending.
  latestTakeBack?.onSince(firstSince - 2 * 3_600_000)
  draw()
  expect(latestTakeBack?.all).toBeUndefined()

  // Releasing holds resolves request 1 immediately, while request 2 waits its 60ms timer.
  meanwhile('answers')
  await Promise.resolve()
  await Promise.resolve()
  draw()
  expect(latestTakeBack?.all).toBeUndefined()

  // Once request 2 finishes, the preview appears.
  await vi.advanceTimersByTimeAsync(60)
  await Promise.resolve()
  await Promise.resolve()
  draw()
  expect(latestTakeBack?.all?.back).toHaveLength(5)
})

test('closing and reopening TakeBack discards an older failing preview response', async () => {
  draw()
  meanwhile('holds')
  meanwhile('fails')
  latestWho?.onTakeBack(agentA)
  draw()
  await vi.advanceTimersByTimeAsync(60)

  // Close and reopen while request 1 is still held; then release request 1 (failing) while request 2 waits.
  latestTakeBack?.onClose()
  draw()
  latestWho?.onTakeBack(agentA)
  draw()
  meanwhile('answers')
  await Promise.resolve()
  await Promise.resolve()
  draw()

  // Stale failure from request 1 must not show while request 2 is still in flight.
  expect(latestTakeBack?.trouble).toBeUndefined()
  expect(latestTakeBack?.all).toBeUndefined()

  // Once request 2 succeeds after server works again, the preview arrives cleanly.
  meanwhile('works')
  await vi.advanceTimersByTimeAsync(60)
  await Promise.resolve()
  await Promise.resolve()
  draw()
  expect(latestTakeBack?.trouble).toBeUndefined()
  expect(latestTakeBack?.all?.back).toHaveLength(5)
})
