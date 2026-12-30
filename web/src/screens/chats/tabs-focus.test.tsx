import { Children, isValidElement, type DependencyList, type EffectCallback, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode, type Ref } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { PAUSE } from '../../parts/hanging.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import { Tabs, type TabHere } from './tabs.tsx'

// Lightweight DOM + keyed React reconciler so `Tabs` runs with real `restKeys`, `PAUSE`,
// `ResizeObserver`, `useLayoutEffect` unmount ordering and focus transitions (no jsdom here).

class FakeNode {
  tag: string
  className = ''
  label = ''
  role = ''
  tabIndex = -1
  clientWidth = 0
  attrs: Record<string, string> = {}
  parent: FakeNode | null = null
  children: FakeNode[] = []
  isConnected = false
  onFocus: (() => void) | undefined
  onBlur: (() => void) | undefined
  onClick: ((event: FakeEvent) => void) | undefined
  onKeyDown: ((event: ReactKeyboardEvent) => void) | undefined

  constructor(tag: string) {
    this.tag = tag
  }

  append(child: FakeNode) {
    if (child.parent) child.remove()
    child.parent = this
    this.children.push(child)
    if (this.isConnected) setConnected(child, true)
  }

  remove() {
    if (!this.parent) return
    this.parent.children = this.parent.children.filter((one) => one !== this)
    this.parent = null
    setConnected(this, false)
  }

  contains(other: unknown): boolean {
    for (let at = other as FakeNode | null | undefined; at; at = at.parent) if (at === this) return true
    return false
  }

  matches(selector: string): boolean {
    if (selector === 'main') return this.tag === 'main'
    if (selector === 'button') return this.tag === 'button'
    if (selector.startsWith('.')) return this.className.split(/\s+/).includes(selector.slice(1))
    const attr = /^\[([^=\]]+)="([^"]*)"\]$/.exec(selector)
    if (attr) return this.getAttribute(attr[1] ?? '') === (attr[2] ?? '')
    return false
  }

  closest(selector: string): FakeNode | null {
    for (const part of selector.split(',').map((one) => one.trim())) {
      if (this.matches(part)) return this
      for (let at = this.parent; at; at = at.parent) if (at.matches(part)) return at
    }
    return null
  }

  querySelector(selector: string): FakeNode | null {
    const parts = selector.trim().split(/\s+/)
    const walk = (node: FakeNode, depth: number): FakeNode | null => {
      for (const child of node.children) {
        if (child.matches(parts[depth] ?? '')) {
          if (depth === parts.length - 1) return child
          const found = walk(child, depth + 1)
          if (found) return found
        }
        const deeper = walk(child, depth)
        if (deeper) return deeper
      }
      return null
    }
    return walk(this, 0)
  }

  focus() {
    focusNode(this)
  }

  get tagName() {
    return this.tag.toUpperCase()
  }

  getAttributeNames() {
    return Object.keys(this.attrs)
  }

  getAttribute(name: string) {
    if (name === 'aria-label') return this.label || null
    if (name === 'role') return this.role || null
    return this.attrs[name] ?? null
  }
}

interface FakeEvent {
  stopPropagation: () => void
  preventDefault: () => void
  defaultPrevented: boolean
}

let activeNode: FakeNode | null = null
let bodyNode = new FakeNode('body')
let fireFocusEvents = true

function focusNode(node: FakeNode) {
  if (!node.isConnected || activeNode === node) return
  const prev = activeNode
  activeNode = node
  if (!fireFocusEvents) return
  prev?.onBlur?.()
  node.onFocus?.()
}

function setConnected(node: FakeNode, connected: boolean) {
  node.isConnected = connected
  // Removing the focused DOM node drops activeElement to body without firing blur, as in browsers.
  if (!connected && activeNode === node) activeNode = bodyNode
  for (const child of node.children) setConnected(child, connected)
}

interface Fiber {
  type: unknown
  key: string | null
  hooks: {
    states: unknown[]
    refs: { current: unknown }[]
    events: { current: (...args: never[]) => unknown }[]
    layouts: { deps: DependencyList | undefined; cleanup: (() => void) | undefined; pending?: EffectCallback | undefined }[]
    effects: { deps: DependencyList | undefined; cleanup: (() => void) | undefined; pending?: EffectCallback | undefined }[]
    cursor: { state: number; ref: number; event: number; layout: number; effect: number }
  }
  dom?: FakeNode
  ref?: Ref<unknown> | undefined
  children: Fiber[]
}

let currentFiber: Fiber | undefined
const renderLoop = { rendering: false, changes: 0 }
let triggerRerender: (() => void) | undefined

function hooks() {
  if (!currentFiber) throw new Error('Hooks called outside component.')
  return currentFiber.hooks
}

const sameDeps = (a: DependencyList | undefined, b: DependencyList | undefined) =>
  a !== undefined && b !== undefined && a.length === b.length && a.every((one, i) => Object.is(one, b[i]))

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
      if (renderLoop.rendering) renderLoop.changes += 1
      else triggerRerender?.()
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
  useLayoutEffect: (start: EffectCallback, deps?: DependencyList) => {
    const h = hooks()
    const i = h.cursor.layout++
    const prev = h.layouts[i]
    if (!prev || !sameDeps(prev.deps, deps)) h.layouts[i] = { deps, cleanup: prev?.cleanup, pending: start }
  },
  useEffect: (start: EffectCallback, deps?: DependencyList) => {
    const h = hooks()
    const i = h.cursor.effect++
    const prev = h.effects[i]
    if (!prev || !sameDeps(prev.deps, deps)) h.effects[i] = { deps, cleanup: prev?.cleanup, pending: start }
  },
}))

vi.mock('../../icons/icon.tsx', () => ({ Icon: () => null }))
vi.mock('../../parts/title.tsx', () => ({ Title: ({ children }: { children?: ReactNode }) => <span>{children}</span> }))
vi.mock('../../parts/button.tsx', () => ({
  Button: ({ children, label, ref }: { children?: ReactNode; label?: string; ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} aria-label={label ?? (typeof children === 'string' ? children : '')}>{children}</button>
  ),
}))
let lastMenuReturnTo: (() => HTMLElement | null | undefined) | undefined
vi.mock('../../parts/menu.tsx', () => ({
  Menu: ({ button, children, returnTo }: { button?: ReactNode; children?: ReactNode; returnTo?: () => HTMLElement | null | undefined }) => {
    lastMenuReturnTo = returnTo
    return <div className="menu">{button}{children}</div>
  },
  MenuItem: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))

function assignRef(ref: Ref<unknown> | undefined, value: unknown) {
  if (typeof ref === 'function') ref(value)
  else if (ref && typeof ref === 'object') (ref as { current: unknown }).current = value
}

function makeFiber(type: unknown, key: string | null): Fiber {
  return {
    type,
    key,
    hooks: { states: [], refs: [], events: [], layouts: [], effects: [], cursor: { state: 0, ref: 0, event: 0, layout: 0, effect: 0 } },
    children: [],
  }
}

function unmountFiber(fiber: Fiber) {
  // Run layout cleanups BEFORE removing DOM nodes, matching React 19 commitDeletionEffectsOnFiber.
  for (const layout of fiber.hooks.layouts) {
    layout.cleanup?.()
    layout.cleanup = undefined
  }
  for (const child of fiber.children) unmountFiber(child)
  for (const effect of fiber.hooks.effects) {
    effect.cleanup?.()
    effect.cleanup = undefined
  }
  if (fiber.ref) assignRef(fiber.ref, null)
  if (fiber.dom) fiber.dom.remove()
}

function collectElements(node: ReactNode, out: ReactElement[] = []): ReactElement[] {
  Children.forEach(node, (child) => {
    if (Array.isArray(child)) collectElements(child, out)
    else if (isValidElement(child)) out.push(child)
  })
  return out
}

function mountOrUpdate(el: ReactElement, prev: Fiber | undefined, parentDom: FakeNode, layoutRuns: (() => void)[], effectRuns: (() => void)[]): Fiber {
  const kind: unknown = el.type
  const key = el.key
  const { props } = el as ReactElement<Record<string, unknown>>

  if (typeof kind === 'function') {
    const fiber = prev && prev.type === kind && prev.key === key ? prev : makeFiber(kind, key)
    if (prev && fiber !== prev) unmountFiber(prev)
    let rendered: ReactNode
    for (let attempt = 0; attempt < 5; attempt++) {
      const before = renderLoop.changes
      fiber.hooks.cursor = { state: 0, ref: 0, event: 0, layout: 0, effect: 0 }
      const saved = currentFiber
      const wasRendering = renderLoop.rendering
      currentFiber = fiber
      renderLoop.rendering = true
      rendered = (kind as (p: Record<string, unknown>) => ReactNode)(props)
      renderLoop.rendering = wasRendering
      currentFiber = saved
      if (renderLoop.changes === before) break
    }
    fiber.children = reconcileChildren(rendered, fiber.children, parentDom, layoutRuns, effectRuns)
    layoutRuns.push(() => {
      for (const layout of fiber.hooks.layouts) {
        if (!layout.pending) continue
        const start = layout.pending
        layout.pending = undefined
        layout.cleanup?.()
        layout.cleanup = start() ?? undefined
      }
    })
    effectRuns.push(() => {
      for (const effect of fiber.hooks.effects) {
        if (!effect.pending) continue
        const start = effect.pending
        effect.pending = undefined
        effect.cleanup?.()
        effect.cleanup = start() ?? undefined
      }
    })
    return fiber
  }

  const fiber = prev && prev.type === kind && prev.key === key ? prev : makeFiber(kind, key)
  if (prev && fiber !== prev) unmountFiber(prev)
  const dom = fiber.dom ?? new FakeNode(typeof kind === 'string' ? kind : 'div')
  fiber.dom = dom
  dom.className = typeof props['className'] === 'string' ? props['className'] : ''
  dom.label = typeof props['aria-label'] === 'string' ? props['aria-label'] : ''
  dom.role = typeof props['role'] === 'string' ? props['role'] : ''
  dom.tabIndex = typeof props['tabIndex'] === 'number' ? props['tabIndex'] : -1
  dom.attrs = {}
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('data-') && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')) dom.attrs[name] = String(value)
  }
  dom.onFocus = typeof props['onFocus'] === 'function' ? (props['onFocus'] as () => void) : undefined
  dom.onBlur = typeof props['onBlur'] === 'function' ? (props['onBlur'] as () => void) : undefined
  dom.onClick = typeof props['onClick'] === 'function' ? (props['onClick'] as (event: FakeEvent) => void) : undefined
  dom.onKeyDown = typeof props['onKeyDown'] === 'function' ? (props['onKeyDown'] as (event: ReactKeyboardEvent) => void) : undefined
  if (dom.parent !== parentDom) parentDom.append(dom)
  fiber.ref = props['ref'] as Ref<unknown> | undefined
  if (fiber.ref) assignRef(fiber.ref, dom)
  fiber.children = reconcileChildren(props['children'] as ReactNode, fiber.children, dom, layoutRuns, effectRuns)
  return fiber
}

function reconcileChildren(children: ReactNode, prev: Fiber[], parentDom: FakeNode, layoutRuns: (() => void)[], effectRuns: (() => void)[]): Fiber[] {
  const list = collectElements(children)
  const keyed = list.some((one) => one.key !== null) || prev.some((one) => one.key !== null)
  if (!keyed) {
    const next: Fiber[] = []
    const max = Math.max(list.length, prev.length)
    for (let i = 0; i < max; i++) {
      const child = list[i]
      const old = prev[i]
      if (!child) {
        if (old) unmountFiber(old)
      } else {
        next.push(mountOrUpdate(child, old, parentDom, layoutRuns, effectRuns))
      }
    }
    return next
  }
  const byKey = new Map(prev.map((one, i) => [one.key ?? `__idx_${String(i)}`, one]))
  const kept = new Set<string>()
  const next: Fiber[] = []
  for (let i = 0; i < list.length; i++) {
    const child = list[i]
    if (!child) continue
    const k = child.key ?? `__idx_${String(i)}`
    kept.add(k)
    const old = byKey.get(k)
    next.push(mountOrUpdate(child, old, parentDom, layoutRuns, effectRuns))
  }
  for (const [k, old] of byKey) {
    if (!kept.has(k)) unmountFiber(old)
  }
  // Keep parentDom.children in the rendered order for querySelector / tab navigation.
  const ordered = next.flatMap((one) => (one.dom ? [one.dom] : one.children.flatMap((c) => (c.dom ? [c.dom] : []))))
  if (ordered.length > 0 && ordered.every((dom) => dom.parent === parentDom)) {
    const rest = parentDom.children.filter((dom) => !ordered.includes(dom))
    parentDom.children = [...ordered, ...rest]
  }
  return next
}

function fakeWindow() {
  let listeners: { type: string; fn: EventListener; capture: boolean }[] = []
  const isCapture = (opt?: boolean | AddEventListenerOptions) => (typeof opt === 'boolean' ? opt : Boolean(opt?.capture))
  return {
    addEventListener(type: string, fn: EventListener, opt?: boolean | AddEventListenerOptions) {
      listeners.push({ type, fn, capture: isCapture(opt) })
    },
    removeEventListener(type: string, fn: EventListener, opt?: boolean | AddEventListenerOptions) {
      const capture = isCapture(opt)
      listeners = listeners.filter((one) => !(one.type === type && one.fn === fn && one.capture === capture))
    },
    pressKey(key: string, target: FakeNode) {
      let state = { stopped: false }
      const event = new Event('keydown', { cancelable: true })
      const origStop = event.stopPropagation.bind(event)
      event.stopPropagation = () => {
        state = { stopped: true }
        origStop()
      }
      Object.assign(event, { key, metaKey: false, ctrlKey: false, altKey: false, isComposing: false, keyCode: 0 })
      Object.defineProperty(event, 'target', { value: target })
      for (const entry of [...listeners]) {
        if (entry.type === 'keydown' && entry.capture) entry.fn(event)
      }
      if (!state.stopped) target.onKeyDown?.(event as unknown as ReactKeyboardEvent)
      if (!state.stopped) {
        for (const entry of [...listeners]) {
          if (entry.type === 'keydown' && !entry.capture) entry.fn(event)
        }
      }
      return event
    },
  }
}

function tab(id: number, more: { isShown?: boolean; says?: TabHere['says'] } = {}): TabHere {
  const chat: ChatRow = {
    id, name: `Chat ${String(id)}`, place: { account: { program: 'claude', account: null } },
    model: 'Model A', used_at: 0, state: 'quiet', found: null,
  }
  return { chat, isShown: more.isShown ?? false, hasWindow: false, says: more.says }
}

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
}

function mountTabs(initial: readonly TabHere[], { width = 900, now: initialNow = initial[0]?.chat.id ?? null, otherWindowFirst = false } = {}) {
  const win = fakeWindow()
  fireFocusEvents = true
  bodyNode = new FakeNode('body')
  bodyNode.isConnected = true

  let otherNewChat: FakeNode | undefined
  if (otherWindowFirst) {
    const otherHead = new FakeNode('header')
    otherHead.className = 'chats-head'
    otherNewChat = new FakeNode('button')
    otherNewChat.className = 'button button-primary button-medium'
    otherNewChat.label = 'New chat'
    otherHead.append(otherNewChat)
    bodyNode.append(otherHead)
  }

  const main = new FakeNode('main')
  const head = new FakeNode('header')
  head.className = 'chats-head'
  const slot = new FakeNode('div')
  slot.className = 'chats-tabs'
  const newChat = new FakeNode('button')
  newChat.className = 'button button-primary button-medium'
  newChat.label = 'New chat'
  const outside = new FakeNode('button')
  outside.label = 'Outside'
  head.append(slot)
  head.append(newChat)
  main.append(head)
  main.append(outside)
  bodyNode.append(main)
  activeNode = bodyNode

  const observed: { target: FakeNode; run: () => void }[] = []
  class FakeResizeObserver {
    #run: () => void
    constructor(run: () => void) { this.#run = run }
    observe(target: FakeNode) {
      target.clientWidth = width
      observed.push({ target, run: this.#run })
    }
    disconnect() { /* nothing */ }
  }

  vi.stubGlobal('window', win)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.stubGlobal('HTMLElement', FakeNode)
  vi.stubGlobal('Element', FakeNode)
  vi.stubGlobal('HTMLTextAreaElement', function FakeTextArea() { /* marker */ })
  vi.stubGlobal('HTMLInputElement', function FakeInput() { /* marker */ })
  vi.stubGlobal('document', {
    body: bodyNode,
    get activeElement() { return activeNode },
    querySelector: (selector: string) => bodyNode.querySelector(selector),
  })

  let tabs = [...initial]
  let now: number | null = initialNow
  let refuseClose = false
  const pressed: number[] = []
  const closed: number[] = []
  let rootFiber: Fiber | undefined
  let renderCount = 0

  const render = () => {
    renderCount += 1
    if (renderCount > 1) return
    while (renderCount > 0) {
      const before = renderCount
      const layoutRuns: (() => void)[] = []
      const effectRuns: (() => void)[] = []
      const el = (
        <Tabs
          tabs={tabs}
          now={now}
          carried={undefined}
          onPress={(id) => { pressed.push(id) }}
          onClose={(id) => {
            closed.push(id)
            if (refuseClose) return
            tabs = tabs.filter(({ chat }) => chat.id !== id)
            if (now === id) now = tabs[0]?.chat.id ?? null
            render()
          }}
          onHold={() => undefined}
        />
      )
      rootFiber = mountOrUpdate(el, rootFiber, slot, layoutRuns, effectRuns)
      for (const run of layoutRuns) run()
      for (const run of effectRuns) run()
      renderCount = renderCount > before ? 1 : 0
    }
  }

  triggerRerender = render
  render()

  const tabOf = (id: number) => slot.querySelector(`[data-tab="${String(id)}"]`)
  const moreButton = () => slot.querySelector('button')

  return {
    newChat,
    otherNewChat,
    outside,
    pressed,
    closed,
    tabOf,
    moreButton,
    menuReturnTo: () => lastMenuReturnTo,
    active: () => activeNode,
    pressKey: (key: string, target: FakeNode = activeNode ?? bodyNode) => win.pressKey(key, target),
    clickClose: (id: number) => {
      const closeBtn = tabOf(id)?.querySelector('.chat-tab-close')
      if (!closeBtn) throw new Error(`No close button for tab ${String(id)}`)
      const event: FakeEvent = { defaultPrevented: false, stopPropagation: () => undefined, preventDefault: () => { event.defaultPrevented = true } }
      closeBtn.onClick?.(event)
    },
    setWidth: (next: number) => {
      for (const one of observed) {
        one.target.clientWidth = next
        one.run()
      }
    },
    setTabs: (next: readonly TabHere[], nextNow: number | null = now) => {
      tabs = [...next]
      now = nextNow
      render()
    },
    setRefuseClose: (next: boolean) => { refuseClose = next },
    /** Simulates losing OS window focus: blur fires on the tab, yet activeElement stays on it. */
    blurWindow: () => {
      fireFocusEvents = false
      activeNode?.onBlur?.()
    },
    unmount: () => {
      activeNode = bodyNode
      if (rootFiber) unmountFiber(rootFiber)
      rootFiber = undefined
    },
  }
}

afterEach(async () => {
  await flushMicrotasks()
  if (vi.isFakeTimers()) vi.advanceTimersByTime(PAUSE)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  triggerRerender = undefined
  currentFiber = undefined
  fireFocusEvents = true
  lastMenuReturnTo = undefined
})

test('when another window closes the focused middle tab, focus goes to the next tab and action keys rest first', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])

  ui.tabOf(2)?.focus()
  expect(ui.active()).toBe(ui.tabOf(2))

  ui.setTabs([tab(1, { isShown: true }), tab(3)])
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.tabOf(3)?.tabIndex).toBe(0)
  // Action keys rest until PAUSE has passed.
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  expect(ui.closed).toEqual([])
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  expect(ui.pressed).toEqual([])
  vi.advanceTimersByTime(PAUSE)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  expect(ui.pressed).toEqual([3])
  ui.unmount()
})

test('when the focused last tab disappears externally, focus goes to the last remaining tab and keys rest', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])

  ui.tabOf(3)?.focus()
  expect(ui.active()).toBe(ui.tabOf(3))

  ui.setTabs([tab(1, { isShown: true }), tab(2)])
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(2))
  expect(ui.tabOf(2)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  expect(ui.closed).toEqual([])
  vi.advanceTimersByTime(PAUSE)
  ui.pressKey('Delete')
  expect(ui.closed).toEqual([2])
  ui.unmount()
})

test('when the only remaining focused tab disappears externally, focus goes to this window’s New chat button and keys rest', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true })], { otherWindowFirst: true })

  ui.tabOf(1)?.focus()
  expect(ui.active()).toBe(ui.tabOf(1))

  ui.setTabs([], null)
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.newChat)
  expect(ui.active()).not.toBe(ui.otherNewChat)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(false)
  ui.unmount()
})

test('in an overflowing row, an externally closed focused tab hands focus to the tab standing in the row now', async () => {
  vi.useFakeTimers()
  // Room for two tabs plus overflow button: (340 - 46) / 146 = 2.
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3, { says: 'asks' })], { width: 340, now: 1 })
  // Initially 1 and 3 show; put focus on 3, then remove 3 so 2 takes its place.
  ui.tabOf(3)?.focus()
  expect(ui.active()).toBe(ui.tabOf(3))

  ui.setTabs([tab(1, { isShown: true }), tab(2)], 1)
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(2))
  expect(ui.tabOf(2)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  ui.pressKey('Enter')
  expect(ui.pressed).toEqual([2])
  ui.unmount()
})

test('when several tabs including the focused one disappear at once, focus goes to the next surviving tab', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3), tab(4)])

  ui.tabOf(2)?.focus()
  ui.setTabs([tab(3), tab(4)], 3)
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  ui.unmount()
})

test('when the window had blurred so went was cleared, activeElement on a removed tab still recovers focus', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])

  ui.tabOf(2)?.focus()
  ui.blurWindow()
  ui.setTabs([tab(1, { isShown: true }), tab(3)])
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.tabOf(3)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  ui.unmount()
})

test('closing an unfocused tab externally neither steals focus nor rests keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])

  ui.tabOf(1)?.focus()
  ui.setTabs([tab(1, { isShown: true }), tab(3)])
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(1))
  ui.pressKey('Enter')
  expect(ui.pressed).toEqual([1])

  // Also when focus is outside the tab row entirely.
  ui.outside.focus()
  ui.setTabs([tab(1, { isShown: true })])
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.outside)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(false)
  ui.unmount()
})

test('when the person closes the tab with Delete, focus moves immediately without resting keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])

  ui.tabOf(2)?.focus()
  ui.pressKey('Delete')
  await flushMicrotasks()

  expect(ui.closed).toEqual([2])
  expect(ui.active()).toBe(ui.tabOf(3))
  // Keys do not rest: pressing Delete right away closes tab 3 immediately.
  ui.pressKey('Delete')
  await flushMicrotasks()
  expect(ui.closed).toEqual([2, 3])
  expect(ui.active()).toBe(ui.tabOf(1))
  ui.unmount()
})

test('when the person closes the last tab with Delete or clicks the close cross on a focused tab, Tabs neither steals focus nor rests keys', async () => {
  vi.useFakeTimers()
  // Clicking the close cross on a focused tab leaves focus handling to ManyChats and does not rest keys.
  const many = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])
  many.tabOf(2)?.focus()
  many.clickClose(2)
  await flushMicrotasks()
  expect(many.closed).toEqual([2])
  expect(many.active()).toBe(bodyNode)
  expect(many.pressKey('Enter').defaultPrevented).toBe(false)
  many.unmount()

  // Pressing Delete on the last tab leaves focus handling to ManyChats and does not rest keys.
  const one = mountTabs([tab(1, { isShown: true })])
  one.tabOf(1)?.focus()
  one.pressKey('Delete')
  await flushMicrotasks()
  expect(one.closed).toEqual([1])
  expect(one.active()).toBe(bodyNode)
  expect(one.pressKey('Enter').defaultPrevented).toBe(false)
  one.unmount()
})

test('clicking the close cross on an unfocused tab keeps focus on the focused tab without resting keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])

  ui.tabOf(1)?.focus()
  ui.clickClose(2)
  await flushMicrotasks()

  expect(ui.closed).toEqual([2])
  expect(ui.active()).toBe(ui.tabOf(1))
  ui.pressKey('Enter')
  expect(ui.pressed).toEqual([1])
  ui.unmount()
})

test('when only one tab fits in the row and it disappears externally, focus goes to the tab that takes its place', async () => {
  vi.useFakeTimers()
  // Room for one tab plus overflow button: (200 - 46) / 146 = 1.
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 200, now: 1 })
  ui.tabOf(1)?.focus()
  expect(ui.active()).toBe(ui.tabOf(1))

  ui.setTabs([tab(2), tab(3)], 2)
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(2))
  expect(ui.tabOf(2)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  ui.unmount()
})

test('unmounting Tabs while a tab has focus (navigating away) does not rest keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2)])
  ui.tabOf(1)?.focus()
  expect(ui.active()).toBe(ui.tabOf(1))

  ui.unmount()
  await flushMicrotasks()

  expect(ui.pressKey('Enter', ui.outside).defaultPrevented).toBe(false)
})

test('when widening the row removes the focused +N button, focus goes to a surviving tab and keys rest', async () => {
  vi.useFakeTimers()
  // Room for two tabs plus overflow button: (340 - 46) / 146 = 2.
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 340, now: 1 })
  const more = ui.moreButton()
  expect(more).not.toBeNull()
  more?.focus()
  expect(ui.active()).toBe(more)

  // Widening enough for all three tabs unmounts the +1 button.
  ui.setWidth(500)
  await flushMicrotasks()

  expect(ui.moreButton()).toBeNull()
  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.tabOf(3)?.tabIndex).toBe(0)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  expect(ui.pressed).toEqual([])
  vi.advanceTimersByTime(PAUSE)
  ui.pressKey('Enter')
  expect(ui.pressed).toEqual([3])
  ui.unmount()
})

test('when another window closes enough tabs that the focused +N button disappears, focus goes to a surviving tab or New chat and keys rest', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 340, now: 1, otherWindowFirst: true })
  ui.moreButton()?.focus()
  expect(ui.active()).toBe(ui.moreButton())

  // Another window closes tab 3: tabs 1 and 2 fit without +1.
  ui.setTabs([tab(1, { isShown: true }), tab(2)], 1)
  await flushMicrotasks()

  expect(ui.moreButton()).toBeNull()
  expect(ui.active()).toBe(ui.tabOf(2))
  expect(ui.tabOf(2)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  expect(ui.closed).toEqual([])
  vi.advanceTimersByTime(PAUSE)

  // Now put +1 back, focus it, and have another window close every tab at once.
  ui.setTabs([tab(1, { isShown: true }), tab(2), tab(3)], 1)
  ui.moreButton()?.focus()
  expect(ui.active()).toBe(ui.moreButton())
  ui.setTabs([], null)
  await flushMicrotasks()

  expect(ui.moreButton()).toBeNull()
  expect(ui.active()).toBe(ui.newChat)
  expect(ui.active()).not.toBe(ui.otherNewChat)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(false)
  ui.unmount()
})

test('closing a tab here while +N has focus moves focus to a surviving tab without resting keys, and open menu returnTo finds a surviving tab or New chat', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 340, now: 1 })
  ui.moreButton()?.focus()
  expect(ui.active()).toBe(ui.moreButton())

  // Clicking the close cross on tab 1 removes +1 as a local action.
  ui.clickClose(1)
  await flushMicrotasks()

  expect(ui.moreButton()).toBeNull()
  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.tabOf(3)?.tabIndex).toBe(0)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  expect(ui.pressed).toEqual([3])

  // Open menu returnTo also resolves to a surviving tab, else this window’s New chat button.
  ui.setTabs([tab(1, { isShown: true }), tab(2), tab(3)], 1)
  const returnTo = ui.menuReturnTo()
  expect(returnTo).toBeDefined()
  ui.setTabs([tab(1, { isShown: true }), tab(2)], 1)
  expect(returnTo?.()).toBe(ui.tabOf(2))
  ui.setTabs([], null)
  expect(returnTo?.()).toBe(ui.newChat)
  ui.unmount()
})

test('unmounting Tabs while +N has focus (navigating away) does not rest keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 340, now: 1 })
  ui.moreButton()?.focus()
  expect(ui.active()).toBe(ui.moreButton())

  ui.unmount()
  await flushMicrotasks()

  expect(ui.pressKey('Enter', ui.outside).defaultPrevented).toBe(false)
})

test('when a local tab close is refused, widening away +N or later external removal still recovers focus and rests keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 340, now: 1 })
  ui.setRefuseClose(true)

  // Clicking × on tab 1 is refused (tab 1 stays in the row), then widening removes focused +1 in the same turn.
  ui.moreButton()?.focus()
  expect(ui.active()).toBe(ui.moreButton())
  ui.clickClose(1)
  ui.setWidth(500)
  await flushMicrotasks()

  expect(ui.moreButton()).toBeNull()
  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  expect(ui.pressed).toEqual([])
  vi.advanceTimersByTime(PAUSE)

  // Clicking × on focused tab 1 is refused; after this turn, another window closing tab 1 still recovers focus and rests keys.
  ui.tabOf(1)?.focus()
  expect(ui.active()).toBe(ui.tabOf(1))
  ui.clickClose(1)
  vi.advanceTimersByTime(10)
  ui.setTabs([tab(2), tab(3)], 2)
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(2))
  expect(ui.tabOf(2)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  expect(ui.closed).toEqual([1, 1])
  ui.unmount()
})
