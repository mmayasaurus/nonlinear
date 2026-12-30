import { Children, isValidElement, type DependencyList, type EffectCallback, type ReactElement, type ReactNode, type Ref } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { PAUSE } from '../../parts/hanging.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { beside, bringUp, closeTab, empty, fillPage, putAway, readPage, saves, type Change, type Room, type View } from './layout.ts'
import { ManyChats } from './many.tsx'

// Lightweight DOM + keyed React reconciler so `ManyChats`, `Chats`, `FirstChat`, `Arrange` and
// pane buttons run with real `useGoesAway`, `useSentIt` and `restKeys` (no jsdom in this workspace).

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
    if (this.matches('.chat-tabs')) return { left: 0, top: 0, width: currentRoom.width, height: 40, right: currentRoom.width, bottom: 40, x: 0, y: 0, toJSON: () => ({}) }
    return { left: 0, top: 40, width: currentRoom.width, height: currentRoom.height, right: currentRoom.width, bottom: 40 + currentRoom.height, x: 0, y: 40, toJSON: () => ({}) }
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

let currentRoom: Room = { width: 1_200, height: 800 }
let roomBox: HTMLElement | null = null
const menuReturnTos = new Map<string, (() => HTMLElement | null | undefined) | undefined>()
const toasts: { text: string; wrong?: boolean | undefined }[] = []

vi.mock('../../parts/toast.tsx', () => ({
  toast: (words: { text: string; wrong?: boolean | undefined }) => {
    toasts.push(words)
    return () => undefined
  },
}))

vi.mock('./places.tsx', () => ({
  useRoom: () => [(box: HTMLElement | null) => { roomBox = box }, { box: roomBox, room: currentRoom }] as const,
  Places: ({ view, children }: { view: View; children: (chat: number) => ReactNode }) => (
    <div className="chats-places">
      {[...view.rects.keys()].map((chat) => <div key={chat}>{children(chat)}</div>)}
    </div>
  ),
}))
vi.mock('../../icons/icon.tsx', () => ({ Icon: () => null }))
vi.mock('../../parts/title.tsx', () => ({ Title: ({ children }: { children?: ReactNode }) => <span>{children}</span> }))
vi.mock('../../parts/keys.tsx', () => ({ Keys: () => null }))
vi.mock('../../parts/refused.tsx', () => ({ Refused: () => null }))
vi.mock('../../parts/button.tsx', () => ({
  Button: ({ children, label, look = 'secondary', onPress, ref }: { children?: ReactNode; label?: string; look?: string; onPress?: () => void; ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} className={`button button-${look}`} aria-label={label ?? (typeof children === 'string' ? children : '')} onClick={onPress}>{children}</button>
  ),
  IconButton: ({ label, onPress, ref }: { label: string; onPress?: () => void; ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} className="icon-button" aria-label={label} onClick={onPress} />
  ),
}))
vi.mock('../../parts/choices.tsx', () => ({
  Answer: ({ children, onPress, ref }: { children: string; onPress: () => void; ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} className="choice choice-answer" aria-label={children} onClick={onPress}>{children}</button>
  ),
}))
vi.mock('../../parts/menu.tsx', () => ({
  Menu: ({ label, button, returnTo }: { label: string; button?: ReactNode; returnTo?: () => HTMLElement | null | undefined }) => {
    menuReturnTos.set(label, returnTo)
    return <div className="menu">{button}</div>
  },
  MenuItem: () => null,
  MenuRule: () => null,
  MenuSection: () => null,
  SubMenu: () => null,
}))
vi.mock('./find.tsx', () => ({ FindChat: () => null }))
vi.mock('./pick.tsx', () => ({ NewChat: () => null }))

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

function unmountFiber(fiber: Fiber) {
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
      fiber.hooks.cursor = { state: 0, ref: 0, memo: 0, event: 0, layout: 0, effect: 0 }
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

function fakeWindow() {
  let listeners: { type: string; fn: EventListener; capture: boolean; once: boolean }[] = []
  const isCapture = (opt?: boolean | AddEventListenerOptions) => (typeof opt === 'boolean' ? opt : Boolean(opt?.capture))
  const remove = (type: string, fn: EventListener, capture: boolean) => {
    listeners = listeners.filter((one) => !(one.type === type && one.fn === fn && one.capture === capture))
  }
  const dispatch = (type: string, props: Record<string, unknown> = {}) => {
    const event = new Event(type, { cancelable: true })
    Object.assign(event, props)
    for (const phase of [true, false]) {
      for (const entry of [...listeners]) {
        if (entry.type === type && entry.capture === phase) {
          if (entry.once) remove(entry.type, entry.fn, entry.capture)
          entry.fn(event)
        }
      }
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
    removeEventListener(type: string, fn: EventListener, opt?: boolean | AddEventListenerOptions) {
      remove(type, fn, isCapture(opt))
    },
    dispatch,
    pressKey(key: string, target: FakeNode) {
      const event = new Event('keydown', { cancelable: true })
      Object.assign(event, { key, metaKey: false, ctrlKey: false, altKey: false, isComposing: false, keyCode: 0 })
      Object.defineProperty(event, 'target', { value: target })
      for (const phase of [true, false]) {
        for (const entry of [...listeners]) {
          if (entry.type === 'keydown' && entry.capture === phase) entry.fn(event)
        }
      }
      return event
    },
    setTimeout: (fn: () => void, ms?: number) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id?: number) => { globalThis.clearTimeout(id) },
  }
}

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
}

const model = (id: number, name: string, program: 'claude' | 'codex'): ModelView => ({
  id, name, place: { account: { program, account: null } }, can: [], usual: {}, note: null,
})
const row = (id: number): ChatRow => ({
  id, name: `Chat ${String(id)}`, place: { account: { program: 'claude', account: null } },
  model: 'Model A', used_at: id, state: 'quiet', found: null,
})

function mountMany(initialPage: JsonValue, { room = { width: 1_200, height: 800 }, otherWindowFirst = false } = {}) {
  const win = fakeWindow()
  currentRoom = room
  roomBox = null
  menuReturnTos.clear()
  toasts.length = 0
  bodyNode = new FakeNode('body')
  bodyNode.isConnected = true

  let otherNewChat: FakeNode | undefined
  if (otherWindowFirst) {
    const otherMain = new FakeNode('main')
    const otherHead = new FakeNode('header')
    otherHead.className = 'chats-head'
    otherNewChat = new FakeNode('button')
    otherNewChat.className = 'button button-primary'
    otherNewChat.label = 'New chat'
    otherHead.append(otherNewChat)
    otherMain.append(otherHead)
    bodyNode.append(otherMain)
  }

  const main = new FakeNode('main')
  bodyNode.append(main)
  activeNode = bodyNode

  class FakeResizeObserver {
    observe(target: FakeNode) { target.clientWidth = 800 }
    disconnect() { /* nothing */ }
  }

  vi.stubGlobal('window', win)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }))
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  vi.stubGlobal('HTMLElement', FakeNode)
  vi.stubGlobal('Element', FakeNode)
  vi.stubGlobal('HTMLTextAreaElement', function FakeTextArea() { /* marker */ })
  vi.stubGlobal('HTMLInputElement', function FakeInput() { /* marker */ })
  vi.stubGlobal('document', {
    body: bodyNode,
    get activeElement() { return activeNode },
    querySelector: (selector: string) => bodyNode.querySelector(selector),
  })

  let page: JsonValue = initialPage
  let chats: ChatRow[] = [row(1), row(2), row(3)]
  let models: ModelView[] = [model(1, 'Model A', 'claude'), model(2, 'Model B', 'codex')]
  let isSavingNew = false
  let pendingNew: (() => void) | undefined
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
        <ManyChats
          list={{ chats, in_trash: 0 }}
          models={models}
          accounts={[]}
          starting={{ isSaving: isSavingNew, refused: undefined }}
          opening={{ isSaving: false, refused: undefined }}
          onSearch={() => undefined}
          found={{ words: '', list: { chats, in_trash: 0 } }}
          onSignIn={() => undefined}
          trash="#trash"
          kept={{
            page,
            onKeep: (next) => {
              page = next
              render()
            },
            onSetAside: () => undefined,
          }}
          onNew={(_m, _t, then) => {
            isSavingNew = true
            pendingNew = () => {
              const id = 99
              chats = [...chats, row(id)]
              isSavingNew = false
              render()
              then(id)
              render()
            }
            render()
          }}
          onOwnWindow={(_chat, then) => { then() }}
        >
          {(chat, standing) => (
            <section className="chat" data-chat={chat}>
              <span className="chat-panes">
                {standing.panes}
                <button className="icon-button" aria-label={`More about Chat ${String(chat)}`} />
                {standing.putAway}
              </span>
              <div className="chat-write"><textarea aria-label="Write to Model" /></div>
            </section>
          )}
        </ManyChats>
      )
      rootFiber = mountOrUpdate(el, rootFiber, main, layoutRuns, effectRuns)
      for (const run of layoutRuns) run()
      for (const run of effectRuns) run()
      renderCount = renderCount > before ? 1 : 0
    }
  }

  triggerRerender = render
  render()

  const findButton = (label: string, within: FakeNode = main): FakeNode | undefined => {
    const walk = (node: FakeNode): FakeNode | undefined => {
      if (node.tag === 'button' && node.label === label) return node
      for (const child of node.children) {
        const found = walk(child)
        if (found) return found
      }
      return undefined
    }
    return walk(within)
  }

  return {
    main,
    otherNewChat,
    toasts,
    findButton,
    chatNode: (id: number) => main.querySelector(`[data-stand="${String(id)}"]`),
    tabNode: (id: number) => main.querySelector(`[data-tab="${String(id)}"]`),
    menuReturnTo: (label: string) => menuReturnTos.get(label),
    active: () => activeNode,
    dispatch: win.dispatch,
    pressKey: (key: string, target: FakeNode = activeNode ?? bodyNode) => win.pressKey(key, target),
    remoteChange: (by: Change) => {
      const next = by(readPage(page).page)
      page = saves({ ...next, last: [...next.last, crypto.randomUUID()] })
      render()
    },
    setRoom: (next: Room) => {
      currentRoom = next
      render()
    },
    setChats: (next: ChatRow[]) => {
      chats = next
      render()
    },
    setModels: (next: ModelView[]) => {
      models = next
      render()
    },
    finishNew: () => {
      const run = pendingNew
      pendingNew = undefined
      run?.()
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
})

test('when another window removes the last shown chat while Arrange has focus, focus goes to this window’s New chat and keys rest', async () => {
  vi.useFakeTimers()
  const ui = mountMany(saves(bringUp(1, null)(empty)), { otherWindowFirst: true })
  const arrange = ui.findButton('Arrange')
  expect(arrange).toBeDefined()
  arrange?.focus()
  expect(ui.active()).toBe(arrange)

  // Arrange menu also returns focus to this window’s New chat if it disappears while open.
  const returnTo = ui.menuReturnTo('Arrange')
  expect(returnTo).toBeDefined()

  ui.remoteChange(putAway(1))
  await flushMicrotasks()

  expect(ui.findButton('Arrange')).toBeUndefined()
  expect(ui.active()).toBe(ui.findButton('New chat'))
  expect(ui.active()).not.toBe(ui.otherNewChat)
  expect(returnTo?.()).toBe(ui.findButton('New chat'))
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(false)
  ui.unmount()
})

test('when Fill the page disappears externally or on resize, focus goes to More about this chat and keys rest', async () => {
  vi.useFakeTimers()
  const two = saves(beside(2, { side: 'right', of: [1] })(bringUp(1, null)(empty)))
  const ui = mountMany(two, { room: { width: 1_000, height: 800 } })
  const chat1 = ui.chatNode(1)
  expect(chat1).not.toBeNull()
  const fill = ui.findButton('Fill the page', chat1 ?? ui.main)
  expect(fill).toBeDefined()
  fill?.focus()
  expect(ui.active()).toBe(fill)

  // Narrowing so chat 1 drops below 400px removes “Fill the page”.
  ui.setRoom({ width: 700, height: 800 })
  await flushMicrotasks()

  expect(ui.findButton('Fill the page', chat1 ?? ui.main)).toBeUndefined()
  expect(ui.active()).toBe(ui.findButton('More about Chat 1', chat1 ?? ui.main))
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)

  // Widen again, focus “Fill the page”, and have another window close chat 2 so chat 1 stands alone.
  ui.setRoom({ width: 1_000, height: 800 })
  const fillAgain = ui.findButton('Fill the page', ui.chatNode(1) ?? ui.main)
  fillAgain?.focus()
  expect(ui.active()).toBe(fillAgain)

  ui.remoteChange(closeTab(2))
  await flushMicrotasks()

  expect(ui.findButton('Fill the page', ui.chatNode(1) ?? ui.main)).toBeUndefined()
  expect(ui.active()).toBe(ui.findButton('More about Chat 1', ui.chatNode(1) ?? ui.main))
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(false)
  ui.unmount()
})

test('pressing “Put it back beside the others” into a narrow column moves focus to More about this chat without resting keys', async () => {
  vi.useFakeTimers()
  const three = beside(3, { side: 'right', of: [2] })(beside(2, { side: 'right', of: [1] })(bringUp(1, null)(empty)))
  const ui = mountMany(saves(fillPage(1)(three)), { room: { width: 1_050, height: 800 } })
  const chat1 = ui.chatNode(1)
  const back = ui.findButton('Put it back beside the others', chat1 ?? ui.main)
  expect(back).toBeDefined()
  back?.focus()
  back?.onPress?.()
  await flushMicrotasks()

  expect(ui.findButton('Put it back beside the others', ui.chatNode(1) ?? ui.main)).toBeUndefined()
  expect(ui.findButton('Fill the page', ui.chatNode(1) ?? ui.main)).toBeUndefined()
  expect(ui.active()).toBe(ui.findButton('More about Chat 1', ui.chatNode(1) ?? ui.main))
  expect(ui.pressKey('Enter').defaultPrevented).toBe(false)
  ui.unmount()
})

test('when FirstChat or one of its model buttons disappears externally, focus recovers and keys rest; starting a chat here does not rest keys', async () => {
  vi.useFakeTimers()
  const ui = mountMany(saves(empty), { otherWindowFirst: true })

  // A single model disappears while its button has focus -> focus moves to “Every model…” and keys rest.
  const modelB = ui.findButton('Model B')
  expect(modelB).toBeDefined()
  modelB?.focus()
  ui.setModels([model(1, 'Model A', 'claude')])
  await flushMicrotasks()
  expect(ui.active()).toBe(ui.findButton('Every model…'))
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)

  // Another window opens a chat while “Every model…” has focus -> focus goes to this window’s main and keys rest.
  ui.remoteChange(bringUp(1, null))
  await flushMicrotasks()
  expect(ui.active()).toBe(ui.main)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)

  // Starting a chat from FirstChat here does not rest keys when FirstChat unmounts.
  ui.remoteChange(closeTab(1))
  await flushMicrotasks()
  const modelA = ui.findButton('Model A')
  modelA?.focus()
  modelA?.onPress?.()
  ui.finishNew()
  await flushMicrotasks()
  expect(ui.pressKey('Enter', ui.findButton('New chat')).defaultPrevented).toBe(false)
  ui.unmount()
})

test('clicking a tab while FirstChat has focus does not rest keys when FirstChat unmounts', async () => {
  vi.useFakeTimers()
  const ui = mountMany(saves(putAway(1)(bringUp(1, null)(empty))))

  // Focus on “Every model…”, then click tab 1 (Tab’s mousedown prevents default so focus stays inside FirstChat).
  const every = ui.findButton('Every model…')
  expect(every).toBeDefined()
  every?.focus()
  ui.tabNode(1)?.onPress?.()
  await flushMicrotasks()
  expect(ui.findButton('Every model…')).toBeUndefined()
  expect(ui.pressKey('Enter', ui.findButton('New chat')).defaultPrevented).toBe(false)

  // Same when focus is on a model Offer button inside FirstChat.
  ui.remoteChange(putAway(1))
  await flushMicrotasks()
  vi.advanceTimersByTime(PAUSE)
  const modelA = ui.findButton('Model A')
  expect(modelA).toBeDefined()
  modelA?.focus()
  ui.tabNode(1)?.onPress?.()
  await flushMicrotasks()
  expect(ui.findButton('Model A')).toBeUndefined()
  expect(ui.pressKey('Enter', ui.findButton('New chat')).defaultPrevented).toBe(false)
  ui.unmount()
})

test('a secondary pointerdown on another chat while dragging keeps the carried chat’s name if it goes to the trash', async () => {
  vi.useFakeTimers()
  const two = saves(beside(2, { side: 'right', of: [1] })(bringUp(1, null)(empty)))
  const ui = mountMany(two)

  const tab1 = ui.tabNode(1)
  const tab2 = ui.tabNode(2)
  expect(tab1).not.toBeNull()
  expect(tab2).not.toBeNull()
  tab1?.onPointerDown?.({ clientX: 50, clientY: 20, button: 0 })
  ui.dispatch('pointermove', { clientX: 400, clientY: 300, shiftKey: false })

  // A secondary button press on chat 2’s tab while dragging chat 1 must not overwrite `heldName`.
  tab2?.onPointerDown?.({ clientX: 200, clientY: 20, button: 2 })

  // Chat 1 goes to the trash before any further pointermove.
  ui.setChats([row(2), row(3)])
  await flushMicrotasks()

  expect(ui.toasts).toEqual([{ text: '“Chat 1” isn’t here any more, so nothing was moved.', wrong: true }])
  ui.unmount()
})
