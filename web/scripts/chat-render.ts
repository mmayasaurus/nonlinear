import { Children, isValidElement, type Context, type DependencyList, type EffectCallback, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode, type Ref } from 'react'
import { vi } from 'vitest'

// The chat tests need focus, refs and effect cleanup in the same order as in a window.
export class FakeNode {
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
  onPress: (() => void) | undefined
  onPointerDown: ((event: Record<string, unknown>) => void) | undefined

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
    if (selector === 'textarea') return this.tag === 'textarea'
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

  getClientRects() {
    return this.isConnected ? [{ width: 28, height: 28 }] : []
  }

  getBoundingClientRect() {
    if (this.matches('.chat-tabs')) return { left: 0, top: 0, width: stage.room.width, height: 40, right: stage.room.width, bottom: 40, x: 0, y: 0, toJSON: () => ({}) }
    return { left: 0, top: 40, width: stage.room.width, height: stage.room.height, right: stage.room.width, bottom: 40 + stage.room.height, x: 0, y: 40, toJSON: () => ({}) }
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

export interface FakeEvent {
  stopPropagation: () => void
  preventDefault: () => void
  defaultPrevented: boolean
}

export const stage = {
  active: null as FakeNode | null,
  body: new FakeNode('body'),
  room: { width: 1_200, height: 800 },
  fireFocusEvents: false,
  rerender: undefined as (() => void) | undefined,
}

function focusNode(node: FakeNode) {
  if (!node.isConnected || stage.active === node) return
  const prev = stage.active
  stage.active = node
  if (!stage.fireFocusEvents) return
  prev?.onBlur?.()
  node.onFocus?.()
}

function setConnected(node: FakeNode, connected: boolean) {
  node.isConnected = connected
  // Removing the focused DOM node drops activeElement to body without firing blur, as in browsers.
  if (!connected && stage.active === node) stage.active = stage.body
  for (const child of node.children) setConnected(child, connected)
}

export interface Fiber {
  type: unknown
  key: string | null
  hooks: {
    states: unknown[]
    refs: { current: unknown }[]
    memos: { deps: DependencyList | undefined; value: unknown }[]
    events: { current: (...args: never[]) => unknown }[]
    layouts: { deps: DependencyList | undefined; cleanup: (() => void) | undefined; pending?: EffectCallback | undefined }[]
    effects: { deps: DependencyList | undefined; cleanup: (() => void) | undefined; pending?: EffectCallback | undefined }[]
    cursor: { state: number; ref: number; memo: number; event: number; layout: number; effect: number }
  }
  dom?: FakeNode
  ref?: Ref<unknown> | undefined
  children: Fiber[]
}

let currentFiber: Fiber | undefined
const renderLoop = { rendering: false, changes: 0 }
const contextValues = new Map<Context<unknown>, unknown>()

function hooks() {
  if (!currentFiber) throw new Error('Hooks called outside component.')
  return currentFiber.hooks
}

const sameDeps = (a: DependencyList | undefined, b: DependencyList | undefined) =>
  a !== undefined && b !== undefined && a.length === b.length && a.every((one, i) => Object.is(one, b[i]))

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  use: <T,>(ctx: Context<T>): T => (contextValues.has(ctx as Context<unknown>) ? contextValues.get(ctx as Context<unknown>) : (ctx as unknown as { _currentValue: T })._currentValue) as T,
  useState: <T,>(initial: T | (() => T)) => {
    const h = hooks()
    const i = h.cursor.state++
    if (!(i in h.states)) h.states[i] = typeof initial === 'function' ? (initial as () => T)() : initial
    const set = (next: T | ((was: T) => T)) => {
      const value = typeof next === 'function' ? (next as (was: T) => T)(h.states[i] as T) : next
      if (Object.is(h.states[i], value)) return
      h.states[i] = value
      if (renderLoop.rendering) renderLoop.changes += 1
      else stage.rerender?.()
    }
    return [h.states[i] as T, set] as const
  },
  useRef: <T,>(initial: T) => {
    const h = hooks()
    const i = h.cursor.ref++
    if (!(i in h.refs)) h.refs[i] = { current: initial }
    return h.refs[i] as { current: T }
  },
  useMemo: <T,>(make: () => T, deps?: DependencyList) => {
    const h = hooks()
    const i = h.cursor.memo++
    const prev = h.memos[i]
    if (!prev || !sameDeps(prev.deps, deps)) h.memos[i] = { deps, value: make() }
    return h.memos[i]?.value as T
  },
  useCallback: <T extends (...args: never[]) => unknown>(fn: T, deps: DependencyList) => {
    const h = hooks()
    const i = h.cursor.memo++
    const prev = h.memos[i]
    if (!prev || !sameDeps(prev.deps, deps)) h.memos[i] = { deps, value: fn }
    return h.memos[i]?.value as T
  },
  useImperativeHandle: () => undefined,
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

function assignRef(ref: Ref<unknown> | undefined, value: unknown) {
  if (typeof ref === 'function') ref(value)
  else if (ref && typeof ref === 'object') (ref as { current: unknown }).current = value
}

function makeFiber(type: unknown, key: string | null): Fiber {
  return {
    type,
    key,
    hooks: { states: [], refs: [], memos: [], events: [], layouts: [], effects: [], cursor: { state: 0, ref: 0, memo: 0, event: 0, layout: 0, effect: 0 } },
    children: [],
  }
}

export function unmountFiber(fiber: Fiber) {
  // Layout cleanup must still see the node that had focus.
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

export function mountOrUpdate(el: ReactElement, prev: Fiber | undefined, parentDom: FakeNode, layoutRuns: (() => void)[], effectRuns: (() => void)[]): Fiber {
  const kind: unknown = el.type
  const key = el.key
  const { props } = el as ReactElement<Record<string, unknown>>

  // Context provider in React 19: `<Ctx value={...}>`
  if (typeof kind === 'object' && kind !== null && '$$typeof' in kind && 'Provider' in kind) {
    const ctx = kind as Context<unknown>
    const prevValue = contextValues.has(ctx) ? contextValues.get(ctx) : undefined
    const hadPrev = contextValues.has(ctx)
    contextValues.set(ctx, props['value'])
    try {
      const fiber = prev && prev.type === kind && prev.key === key ? prev : makeFiber(kind, key)
      if (prev && prev !== fiber) unmountFiber(prev)
      fiber.children = reconcileChildren(props['children'] as ReactNode, fiber.children, parentDom, layoutRuns, effectRuns)
      return fiber
    } finally {
      if (hadPrev) contextValues.set(ctx, prevValue)
      else contextValues.delete(ctx)
    }
  }

  if (typeof kind === 'function') {
    const fiber = prev && prev.type === kind && prev.key === key ? prev : makeFiber(kind, key)
    if (prev && fiber !== prev) unmountFiber(prev)
    let rendered: ReactNode
    for (let attempt = 0; attempt < 5; attempt++) {
      const before = renderLoop.changes
      fiber.hooks.cursor = { state: 0, ref: 0, memo: 0, event: 0, layout: 0, effect: 0 }
      const saved = currentFiber
      const wasRendering = renderLoop.rendering
      currentFiber = fiber
      renderLoop.rendering = true
      try {
        rendered = (kind as (p: Record<string, unknown>) => ReactNode)(props)
      } finally {
        renderLoop.rendering = wasRendering
        currentFiber = saved
      }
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
    if ((name.startsWith('data-') || name === 'aria-haspopup') && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')) dom.attrs[name] = String(value)
  }
  dom.onFocus = typeof props['onFocus'] === 'function' ? (props['onFocus'] as () => void) : undefined
  dom.onBlur = typeof props['onBlur'] === 'function' ? (props['onBlur'] as () => void) : undefined
  dom.onClick = typeof props['onClick'] === 'function' ? (props['onClick'] as (event: FakeEvent) => void) : undefined
  dom.onKeyDown = typeof props['onKeyDown'] === 'function' ? (props['onKeyDown'] as (event: ReactKeyboardEvent) => void) : undefined
  dom.onPress = typeof props['onClick'] === 'function' ? (props['onClick'] as () => void) : undefined
  dom.onPointerDown = typeof props['onPointerDown'] === 'function' ? (props['onPointerDown'] as (event: Record<string, unknown>) => void) : undefined
  if (dom.parent !== parentDom) parentDom.append(dom)
  fiber.ref = props['ref'] as Ref<unknown> | undefined
  if (fiber.ref) assignRef(fiber.ref, dom)
  fiber.children = reconcileChildren(props['children'] as ReactNode, fiber.children, dom, layoutRuns, effectRuns)
  return fiber
}

function reconcileList(list: ReactElement[], prev: Fiber[], parentDom: FakeNode, layoutRuns: (() => void)[], effectRuns: (() => void)[]): Fiber[] {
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

function reconcileChildren(children: ReactNode, prev: Fiber[], parentDom: FakeNode, layoutRuns: (() => void)[], effectRuns: (() => void)[]): Fiber[] {
  // Match React: a nested array child (e.g. `items.map(...)`) keeps its own keyed slot so siblings after it don't shift indices.
  if (Array.isArray(children) && children.some((one) => Array.isArray(one))) {
    const next: Fiber[] = []
    const slots = children as ReactNode[]
    let cursor = 0
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]
      const prefix = `__slot_${String(i)}:`
      const oldSlot = prev.filter((one) => one.key?.startsWith(prefix))
      if (oldSlot.length === 0 && !Array.isArray(slot)) {
        const old = prev[cursor++]
        if (isValidElement(slot)) next.push(mountOrUpdate(slot, old, parentDom, layoutRuns, effectRuns))
        else if (old) unmountFiber(old)
        continue
      }
      cursor += oldSlot.length
      const items = collectElements(slot).map((el, j) => ({ ...el, key: `${prefix}${el.key ?? String(j)}` }))
      next.push(...reconcileList(items, oldSlot, parentDom, layoutRuns, effectRuns))
    }
    for (const old of prev.slice(cursor)) unmountFiber(old)
    return next
  }
  return reconcileList(collectElements(children), prev, parentDom, layoutRuns, effectRuns)
}

interface Entry {
  type: string
  fn: EventListener
  capture: boolean
  once: boolean
}

/** Browser-like window event dispatcher supporting capture phase, `once`, `signal` and `stopPropagation`. */
export function fakeWindow() {
  let listeners: Entry[] = []
  const isCapture = (opt?: boolean | AddEventListenerOptions) => (typeof opt === 'boolean' ? opt : Boolean(opt?.capture))
  const remove = (type: string, fn: EventListener, capture: boolean) => {
    listeners = listeners.filter((one) => !(one.type === type && one.fn === fn && one.capture === capture))
  }
  const dispatch = (type: string, props: Record<string, unknown> = {}, onTarget?: (event: Event) => void, target?: FakeNode) => {
    const state = { stopped: false }
    const event = new Event(type, { cancelable: true })
    const origStop = event.stopPropagation.bind(event)
    event.stopPropagation = () => {
      state.stopped = true
      origStop()
    }
    Object.assign(event, props)
    if (target) Object.defineProperty(event, 'target', { value: target })
    for (const phase of [true, false]) {
      if (!phase && state.stopped) break
      for (const entry of [...listeners]) {
        if (entry.type !== type || entry.capture !== phase) continue
        if (entry.once) remove(entry.type, entry.fn, entry.capture)
        entry.fn(event)
      }
      if (phase && !state.stopped) onTarget?.(event)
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
    pressKey(key: string, target: FakeNode) {
      const props = { key, metaKey: false, ctrlKey: false, altKey: false, isComposing: false, keyCode: 0 }
      return dispatch('keydown', props, (event) => target.onKeyDown?.(event as unknown as ReactKeyboardEvent), target)
    },
    setTimeout: (fn: () => void, ms?: number) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id?: number) => { globalThis.clearTimeout(id) },
  }
}
