import type { DependencyList, EffectCallback, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { RoomProps } from '../screens/rooms/rooms.tsx'

// Minimal stateful React hook harness for testing RoomsGallery across state updates in Node.
const listeners = new Map<string, Set<(event: Event) => void>>()
let hash = '#room-everyone'
const fakeWindow = {
  matchMedia: () => ({ matches: false }),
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

let latestRoom: RoomProps | null = null
vi.mock('../screens/rooms/rooms.tsx', () => ({
  Rooms({ room }: { room: RoomProps | null }) {
    latestRoom = room
    return null
  },
}))

const { RoomsGallery } = await import('./rooms.tsx')

function draw() {
  cursor = 0
  pendingEffects = []
  renderToStaticMarkup(<RoomsGallery />)
  for (const run of pendingEffects.splice(0)) run()
}

function goTo(room: string) {
  hash = `#${room}`
  fakeWindow.dispatchEvent(new Event('hashchange'))
  draw()
}

function meanwhile(what: string) {
  fakeWindow.dispatchEvent(new CustomEvent('gallery-do', { detail: what }))
  draw()
}

async function flush() {
  await vi.runAllTimersAsync()
  draw()
}

beforeEach(() => {
  vi.useFakeTimers()
  slots = []
  cursor = 0
  pendingEffects = []
  listeners.clear()
  latestRoom = null
  hash = '#room-everyone'
})

afterEach(() => {
  for (const slot of slots) if (slot.kind === 'effect') slot.cleanup?.()
  vi.useRealTimers()
})

test('files selected in one room do not appear in another, and a send clears only that room’s sent files', async () => {
  draw()
  expect(latestRoom?.here.name).toBe('Everyone')

  // Add file A in Everyone.
  latestRoom?.onAddFiles?.([new File(['a'], 'a.txt')])
  draw()
  expect(latestRoom?.files.map(({ name }) => name)).toEqual(['a.txt'])
  const keyA = latestRoom?.files[0]?.key ?? ''

  // Switching to Claims and status must not show Everyone's file.
  goTo('room-project-1')
  expect(latestRoom?.here.name).toBe('Claims and status')
  expect(latestRoom?.files).toEqual([])

  // Start sending file A in Everyone while server holds, then add file C in Everyone and file B in Claims and status.
  goTo('room-everyone')
  meanwhile('holds')
  latestRoom?.onSay({ room: 'everyone', text: 'Here is A', names: [], answers: null }, [keyA], () => undefined)
  draw()
  // While waiting for the server, file A stays in "Goes along".
  expect(latestRoom?.files.map(({ name }) => name)).toEqual(['a.txt'])
  latestRoom?.onAddFiles?.([new File(['c'], 'c.txt')])
  draw()
  expect(latestRoom?.files.map(({ name }) => name)).toEqual(['a.txt', 'c.txt'])

  goTo('room-project-1')
  latestRoom?.onAddFiles?.([new File(['b'], 'b.txt')])
  draw()
  expect(latestRoom?.files.map(({ name }) => name)).toEqual(['b.txt'])

  // Server answers Everyone's send: Claims and status keeps file B, Everyone clears only A (keeping C) and attaches A to the message.
  await vi.advanceTimersByTimeAsync(100)
  meanwhile('answers')
  await flush()
  expect(latestRoom?.files.map(({ name }) => name)).toEqual(['b.txt'])

  goTo('room-everyone')
  expect(latestRoom?.files.map(({ name }) => name)).toEqual(['c.txt'])
  const last = latestRoom?.page?.lines.at(-1)
  expect(last && 'said' in last ? last.said.files.map(({ name }) => name) : []).toEqual(['a.txt'])
})

test('a file-only message keeps its file until answered and stands with the file afterwards', async () => {
  draw()
  latestRoom?.onAddFiles?.([new File(['img'], 'shot.png')])
  draw()
  const key = latestRoom?.files[0]?.key ?? ''

  meanwhile('holds')
  latestRoom?.onSay({ room: 'everyone', text: '', names: [], answers: null }, [key], () => undefined)
  draw()
  expect(latestRoom?.files.map(({ name }) => name)).toEqual(['shot.png'])

  await vi.advanceTimersByTimeAsync(100)
  meanwhile('answers')
  await flush()
  expect(latestRoom?.files).toEqual([])
  const last = latestRoom?.page?.lines.at(-1)
  expect(last && 'said' in last ? { text: last.said.text, files: last.said.files.map(({ name }) => name) } : null)
    .toEqual({ text: '', files: ['shot.png'] })
})

test('hiding settled talks is kept per room and does not hide them in other rooms', () => {
  goTo('room-project-1')
  expect(latestRoom?.hidesSettled).toBe(false)
  latestRoom?.onHideSettled?.(true)
  draw()
  expect(latestRoom?.hidesSettled).toBe(true)

  goTo('room-everyone')
  expect(latestRoom?.hidesSettled).toBe(false)

  goTo('room-project-1')
  expect(latestRoom?.hidesSettled).toBe(true)
})
