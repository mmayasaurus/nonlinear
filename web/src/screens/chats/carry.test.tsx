import { type DependencyList, type EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { PAUSE } from '../../parts/hanging.ts'
import { placeAt, useCarry, type Carried, type Lands } from './carry.ts'
import { asTab, beside, bringUp, closeTab, dockAgain, empty, fillPage, floatAt, intoWindow, putAt, putAway, staying, viewOf, type Change, type Page, type Room, type View } from './layout.ts'
import placesCss from './places.css?raw'
import tabsCss from './tabs.css?raw'

// Minimal React hook harness so `useCarry` runs with real state, effects and window events.
interface HookState {
  states: unknown[]
  refs: { current: unknown }[]
  events: { current: (...args: never[]) => unknown }[]
  effects: { deps: DependencyList | undefined; cleanup: (() => void) | undefined; pending?: EffectCallback | undefined }[]
  cursor: { state: number; ref: number; event: number; effect: number }
}

let current: HookState | undefined
let rerender: (() => void) | undefined

function hooks(): HookState {
  if (!current) throw new Error('Hooks called outside Host.')
  return current
}

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useState: <T,>(initial: T | (() => T)) => {
    const h = hooks()
    const i = h.cursor.state++
    if (!(i in h.states)) h.states[i] = typeof initial === 'function' ? (initial as () => T)() : initial
    const set = (next: T | ((was: T) => T)) => {
      const value = typeof next === 'function' ? (next as (was: T) => T)(h.states[i] as T) : next
      if (Object.is(h.states[i], value)) return
      h.states[i] = value
      rerender?.()
    }
    return [h.states[i] as T, set] as const
  },
  useRef: <T,>(initial: T) => {
    const h = hooks()
    const i = h.cursor.ref++
    if (!(i in h.refs)) h.refs[i] = { current: initial }
    return h.refs[i] as { current: T }
  },
  useEffectEvent: <T extends (...args: never[]) => unknown>(fn: T) => {
    const h = hooks()
    const i = h.cursor.event++
    const box = (h.events[i] ??= { current: fn })
    box.current = fn
    return ((...args: Parameters<T>) => box.current(...args)) as T
  },
  useEffect: (start: EffectCallback, deps?: DependencyList) => {
    const h = hooks()
    const i = h.cursor.effect++
    const prev = h.effects[i]
    const changed = !prev || !deps || !prev.deps || deps.length !== prev.deps.length || deps.some((d, j) => !Object.is(d, prev.deps?.[j]))
    if (changed) h.effects[i] = { deps, cleanup: prev?.cleanup, pending: start }
  },
}))

const ROOM: Room = { width: 1_000, height: 800 }
const rect = (left: number, top: number, width: number, height: number) => ({
  left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}),
})

interface Entry {
  type: string
  fn: EventListener
  capture: boolean
  once: boolean
}

/** Browser-like window event dispatcher supporting capture phase, `once`, `signal` and `stopPropagation`. */
function fakeWindow() {
  let listeners: Entry[] = []
  const isCapture = (opt?: boolean | AddEventListenerOptions) => (typeof opt === 'boolean' ? opt : Boolean(opt?.capture))
  const remove = (type: string, fn: EventListener, capture: boolean) => {
    listeners = listeners.filter((one) => !(one.type === type && one.fn === fn && one.capture === capture))
  }
  const dispatch = (type: string, props: Record<string, unknown> = {}, onTarget?: () => void) => {
    const state = { stopped: false }
    const event = new Event(type, { cancelable: true })
    const origStop = event.stopPropagation.bind(event)
    event.stopPropagation = () => {
      state.stopped = true
      origStop()
    }
    Object.assign(event, props)
    for (const phase of [true, false]) {
      if (!phase && state.stopped) break
      for (const entry of [...listeners]) {
        if (entry.type !== type || entry.capture !== phase) continue
        if (entry.once) remove(entry.type, entry.fn, entry.capture)
        entry.fn(event)
      }
      if (phase && !state.stopped) onTarget?.()
    }
    return event
  }
  return {
    addEventListener(type: string, fn: EventListener, opt?: boolean | AddEventListenerOptions) {
      const capture = isCapture(opt)
      const once = typeof opt === 'object' && Boolean(opt.once)
      const signal = typeof opt === 'object' ? opt.signal : undefined
      if (signal?.aborted) return
      listeners.push({ type, fn, capture, once })
      signal?.addEventListener('abort', () => { remove(type, fn, capture) }, { once: true })
    },
    removeEventListener(type: string, fn: EventListener, opt?: boolean | EventListenerOptions) {
      remove(type, fn, isCapture(opt))
    },
    dispatch,
    setTimeout: (fn: () => void, ms?: number) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id?: number) => { globalThis.clearTimeout(id) },
  }
}

/** As `ManyChats` does it: from all that is kept, and not from what shows. */
const afterIn = (page: Page, view: View, room: Room, known?: ReadonlySet<number>) => (chat: number, by: Change) =>
  viewOf(by(page), known, room, staying(view, [chat]))

function mountCarry(initial: Page) {
  const win = fakeWindow()
  vi.stubGlobal('window', win)
  vi.stubGlobal('HTMLElement', function FakeHtmlElement() { /* marker */ })
  vi.stubGlobal('Element', function FakeElement() { /* marker */ })
  vi.stubGlobal('HTMLTextAreaElement', function FakeTextArea() { /* marker */ })
  vi.stubGlobal('HTMLInputElement', function FakeInput() { /* marker */ })

  const dropped: [number, Lands][] = []
  const gone: number[] = []
  let page = initial
  let known: ReadonlySet<number> | undefined
  let view = viewOf(page, known, ROOM, [])
  const placesEl = { getBoundingClientRect: () => rect(0, 40, ROOM.width, ROOM.height) } as unknown as HTMLElement
  const tabsEl = { getBoundingClientRect: () => rect(0, 0, ROOM.width, 40) } as unknown as HTMLElement
  const state: HookState = { states: [], refs: [], events: [], effects: [], cursor: { state: 0, ref: 0, event: 0, effect: 0 } }
  let result: ReturnType<typeof useCarry> | undefined

  function Host() {
    state.cursor = { state: 0, ref: 0, event: 0, effect: 0 }
    result = useCarry({
      view,
      room: ROOM,
      places: () => placesEl,
      tabs: { current: tabsEl },
      onDrop: (chat, lands) => { dropped.push([chat, lands]) },
      onGone: (chat) => { gone.push(chat) },
      after: afterIn(page, view, ROOM, known),
    })
    return null
  }
  const flushEffects = () => {
    for (const effect of state.effects) {
      if (!effect.pending) continue
      const start = effect.pending
      effect.pending = undefined
      effect.cleanup?.()
      effect.cleanup = start() ?? undefined
    }
  }
  let renderCount = 0
  let hold = false
  let pendingRender = false
  const render = () => {
    if (hold) {
      pendingRender = true
      return
    }
    renderCount += 1
    if (renderCount > 1) return
    while (renderCount > 0) {
      const before = renderCount
      current = state
      renderToStaticMarkup(<Host />)
      flushEffects()
      renderCount = renderCount > before ? 1 : 0
    }
  }
  rerender = render
  render()

  const unmount = () => {
    for (const effect of state.effects) effect.cleanup?.()
  }
  return {
    dropped,
    gone,
    carried: (): Carried | null => result?.carried ?? null,
    begin: (...args: Parameters<ReturnType<typeof useCarry>['begin']>) => { result?.begin(...args) },
    setKnown: (next: ReadonlySet<number>) => {
      known = next
      view = viewOf(page, known, ROOM, [])
      render()
    },
    setPage: (next: Page) => {
      page = next
      view = viewOf(page, known, ROOM, [])
      render()
    },
    holdUpdates: () => { hold = true },
    flushUpdates: () => {
      hold = false
      if (!pendingRender) return
      pendingRender = false
      render()
    },
    dispatch: win.dispatch,
    unmount,
  }
}

afterEach(() => {
  rerender = undefined
  current = undefined
  if (vi.isFakeTimers()) vi.advanceTimersByTime(PAUSE)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const docked = [bringUp(1, null), beside(2, { side: 'right', of: [1] }), asTab(3)].reduce((p, fn) => fn(p), empty)
const withFloat = floatAt(2, { left: 200, top: 100, width: 400, height: 400 })([bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'right', of: [2] })].reduce((p, fn) => fn(p), empty))

test('Shift updates the preview while the pointer stands still and counts on pointerup', () => {
  const { begin, carried, dispatch, dropped, unmount } = mountCarry(docked)
  begin(1, { clientX: 100, clientY: 60, button: 0 }, 'head')
  dispatch('pointermove', { clientX: 900, clientY: 440, shiftKey: false })
  expect(carried()?.lands?.at).toBe('place')

  // Holding Shift without moving the pointer turns the preview into floating right away.
  dispatch('keydown', { key: 'Shift', shiftKey: true, repeat: false })
  expect(carried()?.lands?.at).toBe('float')

  // Letting Shift go without moving returns to docking.
  dispatch('keyup', { key: 'Shift', shiftKey: false })
  expect(carried()?.lands?.at).toBe('place')

  // Holding Shift again without moving, then releasing the mouse, floats the chat.
  dispatch('keydown', { key: 'Shift', shiftKey: true, repeat: false })
  expect(carried()?.lands?.at).toBe('float')
  dispatch('pointerup', { clientX: 900, clientY: 440, shiftKey: true })
  expect(dropped).toHaveLength(1)
  expect(dropped[0]?.[1].at).toBe('float')

  // A pointerup whose shiftKey disagrees with the last pointermove still wins.
  begin(1, { clientX: 100, clientY: 60, button: 0 }, 'head')
  dispatch('pointermove', { clientX: 900, clientY: 440, shiftKey: false })
  expect(carried()?.lands?.at).toBe('place')
  dispatch('pointerup', { clientX: 900, clientY: 440, shiftKey: true })
  expect(dropped).toHaveLength(2)
  expect(dropped[1]?.[1].at).toBe('float')
  unmount()
})

test('Shift switches a floating chat drag between floating and docking without pointer movement', () => {
  const { begin, carried, dispatch, dropped, unmount } = mountCarry(withFloat)
  begin(2, { clientX: 250, clientY: 120, button: 0 }, 'head')
  dispatch('pointermove', { clientX: 900, clientY: 440, shiftKey: false })
  expect(carried()?.isFloat).toBe(true)
  expect(carried()?.lands?.at).toBe('float')

  dispatch('keydown', { key: 'Shift', shiftKey: true, repeat: false })
  expect(carried()?.isFloat).toBe(false)
  expect(carried()?.lands?.at).toBe('place')

  dispatch('keyup', { key: 'Shift', shiftKey: false })
  expect(carried()?.isFloat).toBe(true)
  expect(carried()?.lands?.at).toBe('float')

  dispatch('keydown', { key: 'Shift', shiftKey: true, repeat: false })
  dispatch('pointerup', { clientX: 900, clientY: 440, shiftKey: true })
  expect(dropped[0]?.[1].at).toBe('place')
  unmount()
})

test('a floating chat carried by its head over the tabs or outside the room shows the held chip', () => {
  const { begin, carried, dispatch, dropped, unmount } = mountCarry(withFloat)
  begin(2, { clientX: 250, clientY: 120, button: 0 }, 'head')
  // Over the room without Shift: the floating chat moves by itself.
  dispatch('pointermove', { clientX: 400, clientY: 200, shiftKey: false })
  expect(carried()?.isFloat).toBe(true)
  expect(carried()?.lands?.at).toBe('float')

  // Over the tab row: `isFloat` is false so Held shows “Only in the tabs”.
  dispatch('pointermove', { clientX: 400, clientY: 20, shiftKey: false })
  expect(carried()?.lands).toEqual({ at: 'tabs' })
  expect(carried()?.isFloat).toBe(false)

  // Outside both the room and the tab row: `isFloat` is false so Held still follows the pointer.
  dispatch('pointermove', { clientX: -20, clientY: 200, shiftKey: false })
  expect(carried()?.lands).toBeUndefined()
  expect(carried()?.isFloat).toBe(false)

  // Moving back into the room without Shift resumes live floating.
  dispatch('pointermove', { clientX: 400, clientY: 200, shiftKey: false })
  expect(carried()?.lands?.at).toBe('float')
  expect(carried()?.isFloat).toBe(true)

  // Releasing over the tab row puts it away into the tabs.
  dispatch('pointermove', { clientX: 400, clientY: 20, shiftKey: false })
  expect(carried()?.isFloat).toBe(false)
  dispatch('pointerup', { clientX: 400, clientY: 20, shiftKey: false })
  expect(dropped).toEqual([[2, { at: 'tabs' }]])
  unmount()
})

/** What the drag tidies up right after a picture. */
const settled = () => Promise.resolve()

test('a dragged chat that goes to the trash ends the drag at once, rests keys, says so, and moves nothing on release', async () => {
  vi.useFakeTimers()
  const three = [bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'right', of: [2] })].reduce((p, fn) => fn(p), empty)
  const { begin, carried, dispatch, dropped, gone, setKnown, unmount } = mountCarry(three)

  // Drag chat 1 over the center of chat 2.
  begin(1, { clientX: 100, clientY: 60, button: 0 }, 'head')
  dispatch('pointermove', { clientX: 500, clientY: 440, shiftKey: false })
  expect(carried()?.lands).toMatchObject({ at: 'place', target: { side: 'instead', of: [2], fits: true } })

  // Another window trashes chat 1 before release.
  setKnown(new Set([2, 3]))
  await settled()
  expect(carried()).toBeNull()
  expect(gone).toEqual([1])

  // Action keys rest until PAUSE has passed.
  const key = () => dispatch('keydown', { key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, isComposing: false, keyCode: 0 })
  expect(key().defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(key().defaultPrevented).toBe(false)

  // Moving and releasing over chat 2 commits nothing and suppresses the stray click.
  dispatch('pointermove', { clientX: 520, clientY: 440, shiftKey: false })
  expect(carried()).toBeNull()
  dispatch('pointerup', { clientX: 520, clientY: 440, shiftKey: false })
  expect(dropped).toEqual([])
  let clicks = 0
  const releaseClick = dispatch('click', {}, () => { clicks += 1 })
  expect(releaseClick.defaultPrevented).toBe(true)
  expect(clicks).toBe(0)

  // A subsequent normal click works as usual.
  vi.advanceTimersByTime(10)
  dispatch('pointerdown', { clientX: 520, clientY: 440, button: 0 })
  dispatch('pointerup', { clientX: 520, clientY: 440, shiftKey: false })
  const nextClick = dispatch('click', {}, () => { clicks += 1 })
  expect(nextClick.defaultPrevented).toBe(false)
  expect(clicks).toBe(1)
  unmount()
})

test('a chat trashed before the pointer moves far enough cancels quietly, and trashing another chat keeps the drag going', () => {
  vi.useFakeTimers()
  const three = [bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'right', of: [2] })].reduce((p, fn) => fn(p), empty)
  const { begin, carried, dispatch, dropped, gone, setKnown, unmount } = mountCarry(three)

  // Trashing a different chat (chat 3) does not cancel dragging chat 1.
  begin(1, { clientX: 100, clientY: 60, button: 0 }, 'head')
  dispatch('pointermove', { clientX: 500, clientY: 440, shiftKey: false })
  setKnown(new Set([1, 2]))
  expect(carried()?.chat).toBe(1)
  expect(gone).toEqual([])
  const key = () => dispatch('keydown', { key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, isComposing: false, keyCode: 0 })
  expect(key().defaultPrevented).toBe(false)
  dispatch('keydown', { key: 'Escape' })
  dispatch('pointerup', { clientX: 500, clientY: 440, shiftKey: false })

  // Pressing down without moving FAR, then trashing chat 1: no toast, no rested keys, no drag starts afterwards.
  begin(1, { clientX: 100, clientY: 60, button: 0 }, 'head')
  expect(carried()).toBeNull()
  setKnown(new Set([2]))
  expect(gone).toEqual([])
  expect(key().defaultPrevented).toBe(false)
  dispatch('pointermove', { clientX: 500, clientY: 440, shiftKey: false })
  expect(carried()).toBeNull()
  dispatch('pointerup', { clientX: 500, clientY: 440, shiftKey: false })
  expect(dropped).toEqual([])
  unmount()
})

test('a floating chat resized by its corner or a tab dragged ends at once if that chat disappears', async () => {
  vi.useFakeTimers()
  const corner = mountCarry(withFloat)
  corner.begin(2, { clientX: 600, clientY: 500, button: 0 }, 'corner')
  corner.dispatch('pointermove', { clientX: 650, clientY: 540, shiftKey: false })
  expect(corner.carried()?.chat).toBe(2)
  corner.setKnown(new Set([1, 3]))
  await settled()
  expect(corner.carried()).toBeNull()
  expect(corner.gone).toEqual([2])
  corner.dispatch('pointerup', { clientX: 650, clientY: 540, shiftKey: false })
  expect(corner.dropped).toEqual([])
  corner.unmount()

  vi.advanceTimersByTime(PAUSE)
  const tab = mountCarry(docked)
  tab.begin(3, { clientX: 100, clientY: 16, button: 0 }, 'tab')
  tab.dispatch('pointermove', { clientX: 500, clientY: 440, shiftKey: false })
  expect(tab.carried()?.chat).toBe(3)
  tab.setPage(closeTab(3)(docked))
  await settled()
  expect(tab.carried()).toBeNull()
  expect(tab.gone).toEqual([3])
  const key = () => tab.dispatch('keydown', { key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, isComposing: false, keyCode: 0 })
  expect(key().defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(key().defaultPrevented).toBe(false)
  tab.dispatch('pointerup', { clientX: 500, clientY: 440, shiftKey: false })
  expect(tab.dropped).toEqual([])
  let clicks = 0
  expect(tab.dispatch('click', {}, () => { clicks += 1 }).defaultPrevented).toBe(true)
  expect(clicks).toBe(0)
  tab.unmount()
})

test('when a dragged chat disappears and the drag ends in the same moment, only the first of end and lost counts in either order', async () => {
  vi.useFakeTimers()
  const three = [bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'right', of: [2] })].reduce((p, fn) => fn(p), empty)

  // Order 1: pointerup (`end`) runs before the `lost()` microtask flushes.
  const upFirst = mountCarry(three)
  upFirst.begin(1, { clientX: 100, clientY: 60, button: 0 }, 'head')
  upFirst.dispatch('pointermove', { clientX: 500, clientY: 440, shiftKey: false })
  upFirst.setKnown(new Set([2, 3]))
  upFirst.holdUpdates()
  upFirst.dispatch('pointerup', { clientX: 500, clientY: 440, shiftKey: false })
  await settled()
  upFirst.flushUpdates()
  expect(upFirst.dropped).toEqual([])
  expect(upFirst.gone).toEqual([1])
  // `stopClick(false)` clears on its timer and must not have been overwritten by `stopClick(true)`.
  vi.advanceTimersByTime(10)
  let upClicks = 0
  expect(upFirst.dispatch('click', {}, () => { upClicks += 1 }).defaultPrevented).toBe(false)
  expect(upClicks).toBe(1)
  upFirst.unmount()

  // Order 1b: Escape cancels before the `lost()` microtask flushes (no toast, no rested keys).
  vi.advanceTimersByTime(PAUSE)
  const escFirst = mountCarry(three)
  escFirst.begin(1, { clientX: 100, clientY: 60, button: 0 }, 'head')
  escFirst.dispatch('pointermove', { clientX: 500, clientY: 440, shiftKey: false })
  escFirst.setKnown(new Set([2, 3]))
  escFirst.holdUpdates()
  escFirst.dispatch('keydown', { key: 'Escape' })
  await settled()
  escFirst.flushUpdates()
  expect(escFirst.gone).toEqual([])
  const escKey = escFirst.dispatch('keydown', { key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, isComposing: false, keyCode: 0 })
  expect(escKey.defaultPrevented).toBe(false)
  escFirst.unmount()

  // Order 2: `lost()` microtask runs first, then pointerup arrives before the drag listeners clean up.
  vi.advanceTimersByTime(PAUSE)
  const lostFirst = mountCarry(three)
  lostFirst.begin(1, { clientX: 100, clientY: 60, button: 0 }, 'head')
  lostFirst.dispatch('pointermove', { clientX: 500, clientY: 440, shiftKey: false })
  lostFirst.setKnown(new Set([2, 3]))
  lostFirst.holdUpdates()
  await settled()
  lostFirst.dispatch('pointerup', { clientX: 500, clientY: 440, shiftKey: false })
  lostFirst.flushUpdates()
  expect(lostFirst.dropped).toEqual([])
  expect(lostFirst.gone).toEqual([1])
  let lostClicks = 0
  expect(lostFirst.dispatch('click', {}, () => { lostClicks += 1 }).defaultPrevented).toBe(true)
  expect(lostClicks).toBe(0)
  vi.advanceTimersByTime(10)
  expect(lostFirst.dispatch('click', {}, () => { lostClicks += 1 }).defaultPrevented).toBe(false)
  expect(lostClicks).toBe(1)
  lostFirst.unmount()
})

test('a corner resize ends without dropping or toasting if another window stops the chat from floating', async () => {
  vi.useFakeTimers()
  for (const by of [dockAgain(2), putAway(2), intoWindow(2), fillPage(1)] as const) {
    const ui = mountCarry(withFloat)
    ui.begin(2, { clientX: 600, clientY: 500, button: 0 }, 'corner')
    ui.dispatch('pointermove', { clientX: 650, clientY: 540, shiftKey: false })
    expect(ui.carried()?.isFloat).toBe(true)

    ui.setPage(by(withFloat))
    await settled()
    expect(ui.carried()).toBeNull()
    expect(ui.gone).toEqual([])

    const key = () => ui.dispatch('keydown', { key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, isComposing: false, keyCode: 0 })
    expect(key().defaultPrevented).toBe(true)
    vi.advanceTimersByTime(PAUSE)
    expect(key().defaultPrevented).toBe(false)

    ui.dispatch('pointermove', { clientX: 680, clientY: 560, shiftKey: false })
    expect(ui.carried()).toBeNull()
    ui.dispatch('pointerup', { clientX: 680, clientY: 560, shiftKey: false })
    expect(ui.dropped).toEqual([])
    let clicks = 0
    expect(ui.dispatch('click', {}, () => { clicks += 1 }).defaultPrevented).toBe(true)
    expect(clicks).toBe(0)
    ui.unmount()
  }
})

test('a tab drag cancelled with Esc suppresses the click when the button is let go later', () => {
  vi.useFakeTimers()
  const { begin, carried, dispatch, dropped, unmount } = mountCarry(docked)
  let tabClicks = 0
  const clickTab = () => dispatch('click', {}, () => { tabClicks += 1 })

  begin(3, { clientX: 100, clientY: 16, button: 0 }, 'tab')
  dispatch('pointermove', { clientX: 110, clientY: 16, shiftKey: false })
  expect(carried()?.chat).toBe(3)

  dispatch('keydown', { key: 'Escape' })
  expect(carried()).toBeNull()
  expect(dropped).toEqual([])

  // Time passes while the mouse button is still held down.
  vi.advanceTimersByTime(500)

  // Releasing the mouse button over the tab fires pointerup and click: the click must not reach the tab.
  dispatch('pointerup', { clientX: 110, clientY: 16, shiftKey: false })
  const releaseClick = clickTab()
  expect(releaseClick.defaultPrevented).toBe(true)
  expect(tabClicks).toBe(0)

  // A subsequent normal click on the tab works as usual.
  vi.advanceTimersByTime(10)
  dispatch('pointerdown', { clientX: 100, clientY: 16, button: 0 })
  dispatch('pointerup', { clientX: 100, clientY: 16, shiftKey: false })
  const nextClick = clickTab()
  expect(nextClick.defaultPrevented).toBe(false)
  expect(tabClicks).toBe(1)

  // If the button is released outside the window after Esc, the next fresh press still works.
  begin(3, { clientX: 100, clientY: 16, button: 0 }, 'tab')
  dispatch('pointermove', { clientX: 110, clientY: 16, shiftKey: false })
  dispatch('keydown', { key: 'Escape' })
  dispatch('pointerdown', { clientX: 100, clientY: 16, button: 0 })
  dispatch('pointerup', { clientX: 100, clientY: 16, shiftKey: false })
  const outsideNextClick = clickTab()
  expect(outsideNextClick.defaultPrevented).toBe(false)
  expect(tabClicks).toBe(2)
  unmount()
})

test('every drag handle disables browser touch panning', () => {
  expect(placesCss).toMatch(/\.chat-head\s*\{[^}]*touch-action:\s*none/)
  expect(placesCss).toMatch(/\.chat-grip\s*\{[^}]*touch-action:\s*none/)
  expect(tabsCss).toMatch(/\.chat-tab\s*\{[^}]*touch-action:\s*none/)
})

test('the preview of one that will float is held in the room, as where it lands', () => {
  for (const [page, by, isShift] of [[docked, 'head', true], [docked, 'tab', true], [withFloat, 'head', false], [withFloat, 'corner', false]] as const) {
    const chat = page === withFloat ? 2 : by === 'tab' ? 3 : 1
    const { begin, carried, dispatch, dropped, unmount } = mountCarry(page)
    begin(chat, { clientX: 250, clientY: 120, button: 0 }, by)
    dispatch('pointermove', { clientX: 950, clientY: 790, shiftKey: isShift })
    const preview = carried()?.lands
    if (preview?.at !== 'float') throw new Error('Expected it to float.')
    const { left, top, width, height } = preview.box
    expect(left).toBeGreaterThanOrEqual(0)
    expect(top).toBeGreaterThanOrEqual(0)
    expect(left + width).toBeLessThanOrEqual(ROOM.width)
    expect(top + height).toBeLessThanOrEqual(ROOM.height)
    dispatch('pointerup', { clientX: 950, clientY: 790, shiftKey: isShift })
    expect(dropped).toEqual([[chat, preview]])
    expect(viewOf(floatAt(chat, preview.box)(page), undefined, ROOM, [chat]).rects.get(chat)).toEqual(preview.box)
    unmount()
  }
  // The only one on the page can't float, so nothing says that it will.
  const { begin, carried, dispatch, unmount } = mountCarry(bringUp(1, null)(empty))
  begin(1, { clientX: 100, clientY: 60, button: 0 }, 'head')
  dispatch('pointermove', { clientX: 500, clientY: 400, shiftKey: true })
  expect(carried()?.lands).toBeUndefined()
  unmount()
})

test('drop preview matches the prospective layout after putAt', () => {
  const wide: Room = { width: 1_200, height: 800 }
  const two = viewOf(docked, undefined, wide, [])
  const expectMatchesDrop = (view: View, chat: number, room: Room, left: number, top: number, page = view.page) => {
    const lands = placeAt(view, chat, room, left, top, afterIn(page, view, room))
    expect(lands?.at).toBe('place')
    if (lands?.at !== 'place') throw new Error('Expected a place landing.')
    expect(lands.target.fits).toBe(true)
    const committed = viewOf(putAt(chat, lands.target)(page), undefined, room, staying(view, [chat])).rects.get(chat)
    expect(lands.box).toEqual(committed)
    return lands
  }

  // Two equal columns in a 1200px room: dragging 1 to the right edge of 2 lands at x=604.5, width=595.5.
  const rightOfTwo = expectMatchesDrop(two, 1, wide, 1_150, 400)
  expect(rightOfTwo.box).toEqual({ left: 604.5, top: 0, width: 595.5, height: 800 })

  // Dragging 1 onto the center of 2 replaces 2 and takes the whole room.
  const insteadOfTwo = expectMatchesDrop(two, 1, wide, 900, 400)
  expect(insteadOfTwo.box).toEqual({ left: 0, top: 0, width: 1_200, height: 800 })

  // Three-pane layout (1 | 2 / 3): dragging 1 to the right edge of 2 gives 1 half the full width.
  const threePage = [bringUp(1, null), beside(2, { side: 'right', of: [1] }), beside(3, { side: 'below', of: [2] })].reduce((p, fn) => fn(p), empty)
  const three = viewOf(threePage, undefined, wide, [])
  const rightOfTop = expectMatchesDrop(three, 1, wide, 1_150, 200)
  expect(rightOfTop.box.width).toBeCloseTo(595.5)

  // Dragging tab 3 to the right edge of 2 respects LEAST.width (320px), not half of 2 (297.75px).
  const clamped = expectMatchesDrop(two, 3, wide, 1_100, 400)
  expect(clamped.box).toEqual({ left: 880, top: 0, width: 320, height: 800 })

  // Dragging tab 3 to the outer right edge of two equal columns lands at one third of the room, not half.
  const outer = expectMatchesDrop(two, 3, wide, 1_195, 400)
  expect(outer.target).toEqual({ side: 'right', of: [1, 2], fits: true })
  expect(outer.box.width).toBeCloseTo((1_200 - 18) / 3)

  // Four columns in 1000 px: 3 has no room and shows once 1 took the place of 2.
  const four = [bringUp(1, null), ...[2, 3, 4].map((chat) => beside(chat, { side: 'right', of: [chat - 1] }))].reduce((p, fn) => fn(p), empty)
  const room: Room = { width: 1_000, height: 600 }
  const some = viewOf(four, undefined, room, [4, 1, 2])
  expect([...some.rects.keys()]).toEqual([1, 2, 4])
  const middle = some.rects.get(2)
  if (!middle) throw new Error('Expected chat 2 rect.')
  const makesRoom = expectMatchesDrop(some, 1, room, middle.left + middle.width / 2, 300, four)
  expect(makesRoom.target).toEqual({ side: 'instead', of: [2], fits: true })
  expect(makesRoom.box.width).toBeLessThan(400)

  // At each edge of the page it lands beside all of them, also over the gap between two. A little
  // further in it is beside the one under the pointer.
  const column = two.rects.get(1)
  if (!column) throw new Error('Expected chat 1 rect.')
  const gap = column.left + column.width + 1
  for (const [side, left, top] of [['left', 5, 400], ['right', 1_195, 400], ['above', 100, 5], ['above', gap, 5], ['below', gap, 795]] as const) {
    const edge = expectMatchesDrop(two, 3, wide, left, top)
    expect(edge.target).toEqual({ side, of: [1, 2], fits: true })
    if (side === 'above' || side === 'below') expect(edge.box).toMatchObject({ left: 0, width: wide.width })
  }
  expect(expectMatchesDrop(two, 3, wide, 300, 40).target).toEqual({ side: 'above', of: [1], fits: true })

  // When a drop does not fit, the preview stays at the hovered edge of the target.
  const small: Room = { width: 728, height: 572 }
  const narrow = viewOf(docked, undefined, small, [])
  const second = narrow.rects.get(2)
  if (!second) throw new Error('Expected chat 2 rect.')
  const noRoom = placeAt(narrow, 3, small, second.left + second.width - 20, 280, afterIn(docked, narrow, small))
  expect(noRoom?.at).toBe('place')
  if (noRoom?.at !== 'place') throw new Error('Expected a place landing.')
  expect(noRoom.target.fits).toBe(false)
  expect(noRoom.box).toEqual({ left: second.left + second.width / 2, top: 0, width: second.width / 2, height: 572 })
})
