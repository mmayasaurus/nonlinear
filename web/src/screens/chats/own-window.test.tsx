import { Children, isValidElement, use, type Context, type DependencyList, type EffectCallback, type ReactElement, type ReactNode, type Ref } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { PAUSE, useGoesAway } from '../../parts/hanging.ts'
import { ChatLeaving } from './keeps-focus.tsx'
import { bringUp, closeTab, dockAgain, empty, intoWindow, readPage, saves, type Change } from './layout.ts'
import { OwnWindow } from './own-window.tsx'

// Lightweight DOM + React reconciler so `OwnWindow` runs with real `useGoesAway`, `restKeys` and
// `useKeptPage` across mount/unmount transitions (no jsdom in this workspace).

class FakeNode {
  tag: string
  className = ''
  label = ''
  parent: FakeNode | null = null
  children: FakeNode[] = []
  isConnected = false
  onPress: (() => void) | undefined

  /** Whatever is there is drawn. */
  getClientRects() {
    return this.isConnected ? [{}] : []
  }

  constructor(tag: string) {
    this.tag = tag
  }

  append(child: FakeNode) {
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
    if (selector === 'textarea') return this.tag === 'textarea'
    if (selector.startsWith('.')) return this.className.split(/\s+/).includes(selector.slice(1))
    return false
  }

  closest(selector: string): FakeNode | null {
    if (this.matches(selector)) return this
    for (let at = this.parent; at; at = at.parent) if (at.matches(selector)) return at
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
    return []
  }

  getAttribute(name: string) {
    return name === 'aria-label' ? this.label : null
  }
}

let activeNode: FakeNode | null = null
let bodyNode = new FakeNode('body')

function focusNode(node: FakeNode) {
  if (node.isConnected) activeNode = node
}

function setConnected(node: FakeNode, connected: boolean) {
  node.isConnected = connected
  if (!connected && activeNode === node) activeNode = bodyNode
  for (const child of node.children) setConnected(child, connected)
}

interface Fiber {
  type: unknown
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
  context?: { ctx: Context<unknown>; prev: unknown }
}

const contextValues = new Map<Context<unknown>, unknown>()
let currentFiber: Fiber | undefined
let triggerRerender: (() => void) | undefined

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
      triggerRerender?.()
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

vi.mock('../../parts/button.tsx', () => ({
  Button: ({ children, onPress, ref, label }: { children?: ReactNode; onPress?: () => void; ref?: Ref<HTMLButtonElement>; label?: string }) => (
    <button ref={ref} aria-label={label ?? (typeof children === 'string' ? children : '')} onClick={onPress}>{children}</button>
  ),
  IconButton: ({ label, onPress, ref }: { label: string; onPress?: () => void; ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} aria-label={label} onClick={onPress} />
  ),
}))

vi.mock('../../parts/empty.tsx', () => ({
  Empty: ({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) => (
    <div className="empty" aria-label={title}>{children}{actions}</div>
  ),
}))

function assignRef(ref: Ref<unknown> | undefined, value: unknown) {
  if (typeof ref === 'function') ref(value)
  else if (ref && typeof ref === 'object') (ref as { current: unknown }).current = value
}

function makeFiber(type: unknown): Fiber {
  return {
    type,
    hooks: { states: [], refs: [], memos: [], events: [], layouts: [], effects: [], cursor: { state: 0, ref: 0, memo: 0, event: 0, layout: 0, effect: 0 } },
    children: [],
  }
}

function unmountFiber(fiber: Fiber) {
  // Run layout cleanups BEFORE removing DOM nodes, just as React does during commitMutationEffects.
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

function mountOrUpdate(element: ReactNode, prev: Fiber | undefined, parentDom: FakeNode, layoutRuns: (() => void)[], effectRuns: (() => void)[]): Fiber[] {
  const flat: ReactElement[] = []
  Children.forEach(element, (child) => {
    if (isValidElement(child)) flat.push(child)
  })
  if (flat.length === 0) {
    if (prev) unmountFiber(prev)
    return []
  }
  if (flat.length > 1) {
    if (prev) unmountFiber(prev)
    return flat.flatMap((one) => mountOrUpdate(one, undefined, parentDom, layoutRuns, effectRuns))
  }
  const el = flat[0]
  if (!el) return []
  const kind: unknown = el.type
  const { props } = el as ReactElement<Record<string, unknown>>

  // Context provider in React 19: `<Ctx value={...}>`
  if (typeof kind === 'object' && kind !== null && '$$typeof' in kind && 'Provider' in kind) {
    const ctx = kind as Context<unknown>
    const prevValue = contextValues.has(ctx) ? contextValues.get(ctx) : undefined
    const hadPrev = contextValues.has(ctx)
    contextValues.set(ctx, props['value'])
    try {
      const fiber = prev && prev.type === kind ? prev : makeFiber(kind)
      if (prev && prev.type !== kind) unmountFiber(prev)
      fiber.children = reconcileChildren(props['children'] as ReactNode, fiber.children, parentDom, layoutRuns, effectRuns)
      return [fiber]
    } finally {
      if (hadPrev) contextValues.set(ctx, prevValue)
      else contextValues.delete(ctx)
    }
  }

  if (typeof kind === 'function') {
    const reuse = prev?.type === kind
    if (prev && !reuse) unmountFiber(prev)
    const fiber = reuse ? prev : makeFiber(kind)
    fiber.hooks.cursor = { state: 0, ref: 0, memo: 0, event: 0, layout: 0, effect: 0 }
    const saved = currentFiber
    currentFiber = fiber
    const rendered = (kind as (p: Record<string, unknown>) => ReactNode)(props)
    currentFiber = saved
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
    return [fiber]
  }

  if (typeof kind === 'string') {
    const reuse = prev?.type === kind
    if (prev && !reuse) unmountFiber(prev)
    const fiber = reuse ? prev : makeFiber(kind)
    const dom = fiber.dom ?? new FakeNode(kind)
    fiber.dom = dom
    dom.className = typeof props['className'] === 'string' ? props['className'] : ''
    dom.label = typeof props['aria-label'] === 'string' ? props['aria-label'] : ''
    dom.onPress = typeof props['onClick'] === 'function' ? (props['onClick'] as () => void) : undefined
    if (!dom.parent) parentDom.append(dom)
    fiber.ref = props['ref'] as Ref<unknown> | undefined
    if (fiber.ref) assignRef(fiber.ref, dom)
    fiber.children = reconcileChildren(props['children'] as ReactNode, fiber.children, dom, layoutRuns, effectRuns)
    return [fiber]
  }

  return []
}

function reconcileChildren(children: ReactNode, prev: Fiber[], parentDom: FakeNode, layoutRuns: (() => void)[], effectRuns: (() => void)[]): Fiber[] {
  const list: ReactNode[] = []
  Children.forEach(children, (child) => {
    if (isValidElement(child)) list.push(child)
  })
  const next: Fiber[] = []
  const max = Math.max(list.length, prev.length)
  for (let i = 0; i < max; i++) {
    const child = list[i]
    const old = prev[i]
    if (child === undefined) {
      if (old) unmountFiber(old)
    } else {
      next.push(...mountOrUpdate(child, old, parentDom, layoutRuns, effectRuns))
    }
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
      const event = new Event('keydown', { cancelable: true })
      Object.assign(event, { key, metaKey: false, ctrlKey: false, isComposing: false, keyCode: 0 })
      Object.defineProperty(event, 'target', { value: target })
      for (const phase of [true, false]) {
        for (const entry of [...listeners]) {
          if (entry.type === 'keydown' && entry.capture === phase) entry.fn(event)
        }
      }
      return event
    },
  }
}

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
}

const flushAll = async () => {
  await flushMicrotasks()
}

function ChatStandIn({ panes, isTrashing }: { panes: ReactNode; isTrashing: boolean }) {
  const leaving = use(ChatLeaving)
  const section = useGoesAway<HTMLElement>(leaving?.returnTo, () => isTrashing || (leaving?.isOwn?.() ?? false))
  return (
    <section ref={section} className="chat">
      {panes}
      <div className="chat-write">
        <textarea aria-label="Write to Model" />
      </div>
    </section>
  )
}

function mountOwnWindow(initial: JsonValue, { withChat = false, refuses = false } = {}) {
  const win = fakeWindow()
  bodyNode = new FakeNode('body')
  bodyNode.isConnected = true
  const main = new FakeNode('main')
  bodyNode.append(main)
  const outside = new FakeNode('button')
  outside.label = 'Outside'
  bodyNode.append(outside)
  activeNode = bodyNode

  vi.stubGlobal('window', win)
  vi.stubGlobal('HTMLElement', FakeNode)
  vi.stubGlobal('Element', FakeNode)
  vi.stubGlobal('HTMLTextAreaElement', function FakeTextArea() { /* marker */ })
  vi.stubGlobal('HTMLInputElement', function FakeInput() { /* marker */ })
  vi.stubGlobal('document', {
    body: bodyNode,
    get activeElement() { return activeNode },
    querySelector: (selector: string) => bodyNode.querySelector(selector),
  })

  let page: JsonValue = initial
  let isTrashed = false
  let rootFiber: Fiber | undefined
  let keptWrites = 0

  const render = () => {
    const layoutRuns: (() => void)[] = []
    const effectRuns: (() => void)[] = []
    const el = (
      <OwnWindow
        chat={1}
        kept={{
          page,
          onKeep: (next) => {
            keptWrites += 1
            if (refuses) return
            page = next
            render()
          },
          onSetAside: () => undefined,
        }}
      >
        {(panes) =>
          isTrashed ? null : withChat ? (
            <ChatStandIn panes={panes} isTrashing={false} />
          ) : (
            <section className="chat">
              {panes}
              <div className="chat-write">
                <textarea aria-label="Write to Model" />
              </div>
            </section>
          )}
      </OwnWindow>
    )
    const [next] = mountOrUpdate(el, rootFiber, main, layoutRuns, effectRuns)
    rootFiber = next
    for (const run of layoutRuns) run()
    for (const run of effectRuns) run()
  }

  triggerRerender = render
  render()

  const findButton = (label: string): FakeNode | undefined => {
    const walk = (node: FakeNode): FakeNode | undefined => {
      if (node.tag === 'button' && node.label === label) return node
      for (const child of node.children) {
        const found = walk(child)
        if (found) return found
      }
      return undefined
    }
    return walk(main)
  }

  return {
    main,
    outside,
    textarea: () => main.querySelector('.chat-write textarea'),
    putBackButton: () => findButton('Put it back into the big window'),
    showHereButton: () => findButton('Show it here'),
    active: () => activeNode,
    keptWrites: () => keptWrites,
    page: () => readPage(page).page,
    pressKey: (key: string, target: FakeNode = activeNode ?? bodyNode) => win.pressKey(key, target),
    setRemotePage: (next: JsonValue) => {
      page = next
      render()
    },
    remoteChange: (by: Change) => {
      const current = readPage(page).page
      const next = by(current)
      page = saves({ ...next, last: [...next.last, crypto.randomUUID()] })
      render()
    },
    trashChat: () => {
      isTrashed = true
      render()
    },
    unmount: () => {
      activeNode = bodyNode
      if (rootFiber) unmountFiber(rootFiber)
      rootFiber = undefined
    },
  }
}

const inOwnWindow = saves(intoWindow(1)(bringUp(1, null)(empty)))
const inBigWindow = saves({ ...bringUp(1, null)(empty), last: ['from-big-window'] })
const backInOwnWindow = saves({ ...intoWindow(1)(bringUp(1, null)(empty)), last: ['from-other-window'] })

afterEach(async () => {
  await flushAll()
  if (vi.isFakeTimers()) vi.advanceTimersByTime(PAUSE)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  triggerRerender = undefined
  currentFiber = undefined
  contextValues.clear()
})

test('pressing “Put it back into the big window” focuses “Show it here” without resting keys, and pressing “Show it here” returns focus to the chat line', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inOwnWindow)

  const putBack = app.putBackButton()
  expect(putBack).toBeDefined()
  putBack?.focus()
  expect(app.active()).toBe(putBack)

  putBack?.onPress?.()
  await flushAll()

  const showHere = app.showHereButton()
  expect(showHere).toBeDefined()
  expect(app.active()).toBe(showHere)
  // Own action: keys do not rest, so Enter works immediately to undo it.
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)

  showHere?.onPress?.()
  await flushAll()

  const line = app.textarea()
  expect(line).toBeDefined()
  expect(app.active()).toBe(line)
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)
  app.unmount()
})

test('when another window moves the chat to the big window, focus goes to “Show it here” and action keys rest first', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inOwnWindow)

  const line = app.textarea()
  expect(line).toBeDefined()
  line?.focus()
  expect(app.active()).toBe(line)

  app.setRemotePage(inBigWindow)
  await flushAll()

  const showHere = app.showHereButton()
  expect(showHere).toBeDefined()
  expect(app.active()).toBe(showHere)
  // External change: Enter is held back until a pause.
  expect(app.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)
  app.unmount()
})

test('when another window returns the chat to this window while “Show it here” has focus, focus goes to the chat line and keys rest', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inBigWindow)

  const showHere = app.showHereButton()
  expect(showHere).toBeDefined()
  showHere?.focus()
  expect(app.active()).toBe(showHere)

  app.setRemotePage(backInOwnWindow)
  await flushAll()

  const line = app.textarea()
  expect(line).toBeDefined()
  expect(app.active()).toBe(line)
  // External change: action keys on a button rest for PAUSE.
  expect(app.pressKey('Enter', app.outside).defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(app.pressKey('Enter', app.outside).defaultPrevented).toBe(false)
  app.unmount()
})

test('when focus is outside OwnWindow, an external location change neither steals focus nor rests keys', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inOwnWindow)

  app.outside.focus()
  expect(app.active()).toBe(app.outside)

  app.setRemotePage(inBigWindow)
  await flushAll()

  expect(app.active()).toBe(app.outside)
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)
  app.unmount()
})

test('a nested Chat using ChatLeaving neither rests keys on local “Put it back” nor steals focus to main on remote move', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inOwnWindow, { withChat: true })

  // Local press: Chat’s own useGoesAway sees isOwn() === true and does not rest keys.
  const putBack = app.putBackButton()
  putBack?.focus()
  putBack?.onPress?.()
  await flushAll()

  const showHere = app.showHereButton()
  expect(app.active()).toBe(showHere)
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)

  // Return to own window, then another window takes it back: focus goes to “Show it here” (not main) and keys rest.
  showHere?.onPress?.()
  await flushAll()
  expect(app.active()).toBe(app.textarea())

  app.remoteChange(dockAgain(1))
  await flushAll()
  expect(app.active()).toBe(app.showHereButton())
  expect(app.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)

  // If the chat itself disappears (e.g. trashed by another window) while still in its own window, focus falls back to main.
  app.showHereButton()?.onPress?.()
  await flushAll()
  expect(app.active()).toBe(app.textarea())
  app.trashChat()
  await flushAll()
  expect(app.active()).toBe(app.main)
  expect(app.pressKey('Enter').defaultPrevented).toBe(true)
  app.unmount()
})

test('pointer clicks when activeElement is body still move focus to the next control without resting keys', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inOwnWindow, { withChat: true })
  expect(app.active()).toBe(bodyNode)

  app.putBackButton()?.onPress?.()
  await flushAll()
  expect(app.active()).toBe(app.showHereButton())
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)

  // Reset activeElement to body as Safari may on a mouse click.
  bodyNode.focus()
  app.showHereButton()?.onPress?.()
  await flushAll()
  expect(app.active()).toBe(app.textarea())
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)
  app.unmount()
})

test('after a press that led to nothing, a move by another window is not taken for one of this window', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inOwnWindow, { refuses: true })
  const putBack = app.putBackButton()
  putBack?.focus()
  putBack?.onPress?.()
  await flushAll()
  expect(app.showHereButton()).toBeUndefined()
  vi.advanceTimersByTime(1)

  // Whoever is somewhere else stays there.
  app.outside.focus()
  app.setRemotePage(inBigWindow)
  await flushAll()
  expect(app.active()).toBe(app.outside)

  // And whoever is in this window sees it first.
  app.showHereButton()?.focus()
  app.showHereButton()?.onPress?.()
  await flushAll()
  vi.advanceTimersByTime(1)
  app.setRemotePage(backInOwnWindow)
  await flushAll()
  expect(app.active()).toBe(app.textarea())
  expect(app.pressKey('Enter', app.putBackButton()).defaultPrevented).toBe(true)
  app.unmount()
})

test('when another window closes this chat’s tab, it stays only in its own window until brought back to the big window', async () => {
  vi.useFakeTimers()
  const withOther = saves(intoWindow(1)(bringUp(1, null)(bringUp(2, null)(empty))))
  const app = mountOwnWindow(withOther, { withChat: true })

  const line = app.textarea()
  expect(line).toBeDefined()
  line?.focus()
  expect(app.active()).toBe(line)

  // Another window closes chat 1’s tab: chat 1 is in neither tabs nor windows, so it stands nowhere in the big window.
  app.remoteChange(closeTab(1))
  await flushAll()
  expect(app.page().tabs).toEqual([2])
  expect(app.page().windows).toEqual([])
  expect(app.textarea()).toBe(line)
  expect(app.showHereButton()).toBeUndefined()
  expect(app.active()).toBe(line)
  expect(app.keptWrites()).toBe(0)
  expect(app.pressKey('Enter', app.outside).defaultPrevented).toBe(false)

  // Putting it back from here returns it to the big window and switches this window to “Show it here”.
  app.putBackButton()?.focus()
  app.putBackButton()?.onPress?.()
  await flushAll()
  expect(app.page().tabs).toEqual([2, 1])
  expect(app.page().windows).toEqual([])
  expect(app.showHereButton()).toBeDefined()
  expect(app.active()).toBe(app.showHereButton())
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)

  // Show it here again, close its tab from another window, and then reopen it in the big window.
  app.showHereButton()?.onPress?.()
  await flushAll()
  expect(app.active()).toBe(app.textarea())
  app.remoteChange(closeTab(1))
  await flushAll()
  expect(app.textarea()).not.toBeNull()
  expect(app.showHereButton()).toBeUndefined()

  app.remoteChange(bringUp(1, 2))
  await flushAll()
  expect(app.showHereButton()).toBeDefined()
  expect(app.active()).toBe(app.showHereButton())
  expect(app.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)
  app.unmount()
})
