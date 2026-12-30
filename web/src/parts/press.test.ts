import { afterEach, expect, test, vi } from 'vitest'
import { lineOf } from './press.ts'

interface Rect { left: number; right: number; top: number; bottom: number }

/** A small DOM for `press.ts`: enough for the pointer, the wheel, two lists, and both observers. */
async function harness() {
  vi.useFakeTimers()
  vi.resetModules()

  const held: { why: string; on: string }[] = []
  let now = 0
  let measures = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)

  const frames = new Map<number, FrameRequestCallback>()
  let nextFrame = 1
  const raf = (fn: FrameRequestCallback) => {
    const id = nextFrame++
    frames.set(id, fn)
    return id
  }
  const caf = (id: number) => {
    frames.delete(id)
  }
  const flushFrame = () => {
    const batch = [...frames.entries()]
    frames.clear()
    for (const [, fn] of batch) fn(now)
  }

  class FakeNode extends EventTarget {
    parentElement: FakeElement | null = null
    get isConnected(): boolean {
      return root.contains(this)
    }

    contains(other: FakeNode | null): boolean {
      for (let at = other; at !== null; at = at.parentElement) if (at === this) return true
      return false
    }
  }

  class FakeText extends FakeNode {
    nodeValue: string
    constructor(value: string) {
      super()
      this.nodeValue = value
    }
  }

  class FakeElement extends FakeNode {
    tagName: string
    children: FakeElement[] = []
    firstChild: FakeText | null = null
    attrs = new Map<string, string>()
    dataset: Record<string, string> = {}
    scrollLeft = 0
    scrollTop = 0
    rect: Rect = { left: 0, right: 0, top: 0, bottom: 0 }

    constructor(tag: string, text = '') {
      super()
      this.tagName = tag.toUpperCase()
      if (text !== '') {
        const node = new FakeText(text)
        node.parentElement = this
        this.firstChild = node
      }
    }

    get textContent(): string {
      if (this.children.length > 0) return this.children.map((one) => one.textContent).join('')
      return this.firstChild?.nodeValue ?? ''
    }

    set textContent(value: string) {
      const node = new FakeText(value)
      node.parentElement = this
      this.firstChild = node
    }

    append(child: FakeElement) {
      child.parentElement = this
      this.children.push(child)
      return child
    }

    remove() {
      if (!this.parentElement) return
      this.parentElement.children = this.parentElement.children.filter((one) => one !== this)
      this.parentElement = null
    }

    getAttribute(name: string): string | null {
      return this.attrs.get(name) ?? null
    }

    setAttribute(name: string, value: string) {
      this.attrs.set(name, value)
      if (name.startsWith('data-')) {
        const key = name.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase())
        this.dataset[key] = value
      }
    }

    removeAttribute(name: string) {
      this.attrs.delete(name)
      if (name.startsWith('data-')) {
        const key = name.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase())
        const next: Record<string, string> = {}
        for (const [k, v] of Object.entries(this.dataset)) if (k !== key) next[k] = v
        this.dataset = next
      }
    }

    matches(selector: string): boolean {
      // How `lineOf` asks: a line, and not a cell in it.
      const line = /^\[data-key\]:not\((.*)\)$/.exec(selector)
      if (line) return this.attrs.has('data-key') && !line[1]?.includes(`[role=${this.attrs.get('role') ?? ''}]`)
      return selector.split(',').some((part) => {
        const s = part.trim()
        if (s === 'button') return this.tagName === 'BUTTON'
        if (s === 'a[href]') return this.tagName === 'A' && this.attrs.has('href')
        if (s.startsWith('.')) return this.attrs.get('class') === s.slice(1)
        if (s === '[role=dialog]' || s === '[role=menu]') return s === `[role=${this.attrs.get('role') ?? ''}]`
        if (s === '[role=row]') return this.attrs.get('role') === 'row'
        if (s === '[role=option]') return this.attrs.get('role') === 'option'
        if (s === '[data-takes-press]') return this.attrs.has('data-takes-press')
        if (s === '[data-key]') return this.attrs.has('data-key')
        if (s === '[data-again]') return this.attrs.has('data-again')
        return false
      })
    }

    closest(selector: string): FakeElement | null {
      if (this.matches(selector)) return this
      for (let at = this.parentElement; at !== null; at = at.parentElement) if (at.matches(selector)) return at
      return null
    }

    querySelectorAll(selector: string): FakeElement[] {
      const found: FakeElement[] = []
      const walk = (node: FakeElement) => {
        for (const child of node.children) {
          if (child.matches(selector)) found.push(child)
          walk(child)
        }
      }
      walk(this)
      return found
    }

    getBoundingClientRect(): DOMRect {
      measures++
      const { left, right, top, bottom } = this.rect
      return { left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }
    }
  }

  // Observers fire in creation order, just as the DOM specifies.
  interface Watched { target: FakeNode; options: MutationObserverInit }
  const observers: FakeObserver[] = []
  let deliveries = 0
  let microtaskScheduled = false
  const drainObservers = () => {
    microtaskScheduled = false
    for (const obs of observers) obs.deliver()
  }

  class FakeObserver {
    private callback: MutationCallback
    private watched: Watched[] = []
    private records: MutationRecord[] = []

    constructor(callback: MutationCallback) {
      this.callback = callback
      observers.push(this)
    }

    observe(target: FakeNode, options: MutationObserverInit = {}) {
      // A second observe on the same node replaces the first set of options.
      this.watched = this.watched.filter((watch) => watch.target !== target)
      this.watched.push({ target, options })
    }

    disconnect() {
      this.watched = []
      this.records = []
    }

    optionsFor(target: FakeNode) {
      return this.watched.find(({ target: root }) => root === target)?.options
    }

    takeRecords(): MutationRecord[] {
      const out = this.records
      this.records = []
      return out
    }

    enqueue(target: FakeNode, type: MutationRecordType, attributeName?: string) {
      const hits = this.watched.some(({ target: root, options }) => {
        const inScope = root === target || (options.subtree === true && root.contains(target))
        if (!inScope) return false
        if (type === 'childList') return options.childList === true
        if (type === 'characterData') return options.characterData === true
        if (options.attributes !== true) return false
        return !options.attributeFilter || (attributeName !== undefined && options.attributeFilter.includes(attributeName))
      })
      if (!hits) return
      this.records.push({ type, target: target as unknown as Node, attributeName: attributeName ?? null } as MutationRecord)
      if (!microtaskScheduled) {
        microtaskScheduled = true
        queueMicrotask(drainObservers)
      }
    }

    deliver() {
      if (this.records.length === 0) return
      deliveries++
      const batch = this.takeRecords()
      this.callback(batch, this as unknown as MutationObserver)
    }
  }

  const notify = (target: FakeNode, type: MutationRecordType, attributeName?: string) => {
    for (const obs of observers) obs.enqueue(target, type, attributeName)
  }

  // FIFO MessageChannel whose messages can be delivered one by one.
  const messages: (() => void)[] = []
  class FakeMessageChannel {
    port1: { onmessage: ((event: MessageEvent<unknown>) => void) | null } = { onmessage: null }
    port2 = {
      postMessage: (data: unknown) => {
        messages.push(() => {
          this.port1.onmessage?.({ data } as MessageEvent<unknown>)
        })
      },
    }
  }

  const deliverOneMessage = () => {
    const next = messages.shift()
    if (!next) throw new Error('No pending message on MessageChannel')
    next()
  }
  const flushMessages = () => {
    while (messages.length > 0) deliverOneMessage()
  }

  class FakePointerEvent extends Event {
    clientX: number
    clientY: number
    button: number
    isPrimary: boolean
    pointerType: string
    detail: number
    pointerId: number
    constructor(type: string, init: PointerEventInit & { detail?: number } = {}) {
      super(type, { bubbles: init.bubbles ?? true, cancelable: init.cancelable ?? true })
      this.clientX = init.clientX ?? 0
      this.clientY = init.clientY ?? 0
      this.button = init.button ?? 0
      this.isPrimary = init.isPrimary ?? true
      this.pointerType = init.pointerType ?? 'mouse'
      this.detail = init.detail ?? 1
      this.pointerId = init.pointerId ?? 1
    }
  }

  class FakeWheelEvent extends Event {
    private path: EventTarget[]
    constructor(type: string, path: EventTarget[]) {
      super(type, { bubbles: true })
      this.path = path
    }
    override composedPath(): EventTarget[] {
      return this.path
    }
  }

  class FakeKeyboardEvent extends Event {
    key: string
    constructor(type: string, init: { key?: string } = {}) {
      super(type, { bubbles: true })
      this.key = init.key ?? ''
    }
  }

  const win = Object.assign(new EventTarget(), {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  })
  win.addEventListener('nonlinear-press-held', (event) => {
    held.push((event as CustomEvent<{ why: string; on: string }>).detail)
  })

  const root = new FakeElement('div')
  class FakeDocument extends FakeNode {
    scrollingElement = root
    override contains(other: FakeNode | null): boolean {
      return root.contains(other)
    }
    querySelectorAll(selector: string) {
      return root.querySelectorAll(selector)
    }
    elementFromPoint(x: number, y: number): FakeElement | null {
      // A button in a row takes the pointer before its row does.
      const hit = root.querySelectorAll('button, a[href], [role=row]').findLast(({ rect }) =>
        x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)
      return hit ?? null
    }
  }
  const doc = new FakeDocument()

  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  vi.stubGlobal('Node', FakeNode)
  vi.stubGlobal('Element', FakeElement)
  vi.stubGlobal('Document', FakeDocument)
  vi.stubGlobal('MutationObserver', FakeObserver)
  vi.stubGlobal('MessageChannel', FakeMessageChannel)
  vi.stubGlobal('PointerEvent', FakePointerEvent)
  vi.stubGlobal('WheelEvent', FakeWheelEvent)
  vi.stubGlobal('KeyboardEvent', FakeKeyboardEvent)
  vi.stubGlobal('requestAnimationFrame', raf)
  vi.stubGlobal('cancelAnimationFrame', caf)

  const pressModule = await import('./press.ts')

  const send = (target: FakeNode, event: Event) => {
    Object.defineProperty(event, 'target', { value: target, configurable: true })
    win.dispatchEvent(event)
    return !event.defaultPrevented
  }
  const pointer = (type: 'pointerover' | 'pointermove' | 'pointerdown', target: FakeElement, x: number, y: number) =>
    send(target, new FakePointerEvent(type, { clientX: x, clientY: y, detail: 1 }))
  const wheel = (list: FakeElement) => send(list, new FakeWheelEvent('wheel', [list, root, doc, win]))
  const scroll = (list: FakeElement | FakeDocument) => send(list, new Event('scroll'))
  const scrollEnd = (list: FakeElement) => send(list, new Event('scrollend'))

  const makeList = (prefix: string, count: number, role?: string) => {
    const list = root.append(new FakeElement('div'))
    const items: FakeElement[] = []
    for (let i = 0; i < count; i++) {
      const one = list.append(new FakeElement('button', `${prefix} ${String(i)}`))
      if (role) {
        one.setAttribute('role', role)
        one.setAttribute('data-key', `${prefix}-${String(i)}`)
      }
      one.rect = { left: 0, right: 200, top: i * 40, bottom: (i + 1) * 40 }
      items.push(one)
    }
    const at = (i: number) => {
      const one = items[i]
      if (!one) throw new Error(`Missing item ${String(i)}`)
      return one
    }
    const shift = (by: number) => {
      for (const one of items) {
        one.rect = { ...one.rect, top: one.rect.top + by, bottom: one.rect.bottom + by }
      }
    }
    return { list, items, at, shift }
  }

  const setText = (one: FakeElement, words: string) => {
    const text = one.firstChild
    if (!text) throw new Error('Missing text node')
    text.nodeValue = words
    notify(text, 'characterData')
  }

  const flushMicrotasks = async () => {
    await Promise.resolve()
    await Promise.resolve()
  }

  return {
    root, doc, held, makeList, pointer, wheel, scroll, scrollEnd, notify, setText,
    flushFrame, flushMessages, deliverOneMessage, flushMicrotasks,
    measures: () => measures,
    deliveries: () => deliveries,
    isObserving: (target: FakeNode) => observers.some((obs) => obs.optionsFor(target)),
    observations: (target: FakeNode) => observers.flatMap((obs) => obs.optionsFor(target) ?? []),
    advance: (ms: number) => {
      now += ms
      vi.advanceTimersByTime(ms)
    },
    restPresses: pressModule.restPresses,
    Element: FakeElement,
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('a text-only agent change on the button under the pointer while a list rolls holds for 0.4 s, not 1.5 s', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  // Pointer hovers line 1 first (creates `watching` before `changes`).
  h.pointer('pointerover', at(1), 50, 60)
  // Wheel rolls the list so line 2 lies at y = 60.
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()
  // WebKit reports line 2 under the pointer while the list is still rolling (before 2 rAFs).
  h.pointer('pointerover', at(2), 50, 60)
  // React updates the text node's `nodeValue` alone (a pure `characterData` mutation).
  h.setText(at(2), 'something else')
  await h.flushMicrotasks()

  h.advance(200)
  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(false)
  h.advance(210)
  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(true)
})

test('a text-only agent change that shifts another line under the pointer while a list rolls still holds', async () => {
  const h = await harness()
  const { list, items, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()
  h.pointer('pointerover', at(2), 50, 60)
  // A line above wraps onto a second line by text alone, pushing line 1 back onto y = 60.
  for (const one of items.slice(1)) {
    one.rect = { ...one.rect, top: one.rect.top + 40, bottom: one.rect.bottom + 40 }
  }
  h.setText(at(0), 'a much longer title that wraps onto a second line')
  await h.flushMicrotasks()

  // WebKit notices line 1 is now under the pointer while the list is still rolling.
  h.pointer('pointerover', at(1), 50, 60)
  h.advance(50)
  expect(h.pointer('pointerdown', at(1), 50, 60)).toBe(false)
  h.advance(360)
  expect(h.pointer('pointerdown', at(1), 50, 60)).toBe(true)
})

test('a text-only agent change on a wheel-brought button before pointerover still holds while rolling', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()
  // Before WebKit fires pointerover on line 2, an agent rewrites line 2's text node.
  h.setText(at(2), 'something else')
  await h.flushMicrotasks()

  h.pointer('pointerover', at(2), 50, 60)
  h.advance(50)
  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(false)
  h.advance(360)
  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(true)
})

test('a line that changes its words in the very same turn as a scroll still waits', async () => {
  const h = await harness()
  const { list, at } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)
  h.wheel(list)
  h.scroll(list)
  h.setText(at(1), 'something else')
  await h.flushMicrotasks()
  h.flushMessages()

  expect(h.pointer('pointerdown', at(1), 50, 60)).toBe(false)
})

test('a harmless text update in a rolling row leaves a wheel-brought press free', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('row', 6, 'row')
  h.pointer('pointerover', at(1), 50, 60)
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()
  // A relative time inside the row updates without moving the row.
  h.setText(at(2), '3m ago')
  await h.flushMicrotasks()

  h.pointer('pointerover', at(2), 50, 60)
  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(true)
})

test('a stale roll message from an older list does not end rolling of a newer list', async () => {
  const h = await harness()
  const first = h.makeList('a', 6, 'row')
  const second = h.makeList('b', 6, 'row')
  h.pointer('pointerover', second.at(1), 50, 60)

  // First list rolls, queuing its MessageChannel message.
  h.wheel(first.list)
  first.list.scrollTop = 40
  h.scroll(first.list)

  // Second list rolls before the first list's message is delivered.
  h.wheel(second.list)
  second.list.scrollTop = 40
  h.scroll(second.list)

  // The first list's older message arrives before the second list finishes drawing its rolled rows.
  h.deliverOneMessage()

  // Now the second list's virtualizer recycles the row under the pointer for the scrolled-in item.
  second.at(1).setAttribute('data-key', 'b-9')
  h.notify(second.at(1), 'attributes', 'data-key')
  h.notify(second.list, 'childList')
  await h.flushMicrotasks()

  // Now the second list's own roll message arrives and drawing finishes.
  h.deliverOneMessage()
  h.flushFrame()
  h.flushFrame()

  expect(h.pointer('pointerdown', second.at(1), 50, 60)).toBe(true)
})

test('a stale roll message from an earlier scroll of the same list does not end a second scroll', async () => {
  const h = await harness()
  const { list, at } = h.makeList('b', 6, 'row')
  h.pointer('pointerover', at(1), 50, 60)

  h.wheel(list)
  list.scrollTop = 40
  h.scroll(list)
  list.scrollTop = 80
  h.scroll(list)

  // First scroll's message arrives before the second scroll finishes recycling the row.
  h.deliverOneMessage()
  at(1).setAttribute('data-key', 'b-9')
  h.notify(at(1), 'attributes', 'data-key')
  h.notify(list, 'childList')
  await h.flushMicrotasks()

  h.deliverOneMessage()
  h.flushFrame()
  h.flushFrame()

  expect(h.pointer('pointerdown', at(1), 50, 60)).toBe(true)
})

test('leaving a rolling list clears rolling immediately so an outside mutation still holds', async () => {
  const h = await harness()
  const { list, at } = h.makeList('a', 6, 'row')
  const outside = h.root.append(new h.Element('button', 'Outside'))
  outside.setAttribute('data-key', 'out-1')
  outside.rect = { left: 300, right: 400, top: 0, bottom: 40 }
  h.pointer('pointerover', at(1), 50, 60)

  // List rolls, leaving its message in flight.
  h.wheel(list)
  list.scrollTop = 40
  h.scroll(list)

  // Once the pointer leaves, the pending scroll can't explain a change outside the list.
  h.pointer('pointerover', outside, 350, 20)
  outside.setAttribute('data-key', 'out-2')
  h.notify(outside, 'attributes', 'data-key')
  await h.flushMicrotasks()
  h.flushMessages()

  expect(h.pointer('pointerdown', outside, 350, 20)).toBe(false)
})

for (const kind of ['agent', 'page'] as const) {
  test(`an unrelated ${kind} update in a noted list cannot shorten a newer restPresses hold`, async () => {
    const h = await harness()
    const { list, at, shift } = h.makeList('line', 6)
    h.pointer('pointerover', at(1), 50, 60)

    // Wheel rolls the list (still rolling: before 2 rAFs).
    h.wheel(list)
    list.scrollTop = 40
    shift(-40)
    h.scroll(list)
    h.scrollEnd(list)
    h.flushMessages()

    // At t = 10, an agent pushes line 1 back under the pointer while rolling -> LOOKED (400 ms, ends at 410).
    h.advance(10)
    shift(40)
    h.notify(list, 'childList')
    await h.flushMicrotasks()
    h.pointer('pointerover', at(1), 50, 60)

    // At t = 200, a screen calls restPresses() -> SEEN (1500 ms, ends at 1700).
    h.advance(190)
    h.restPresses()

    // At t = 250, an unrelated agent mutation or slight page scroll preserves line 1's older brought.
    h.advance(50)
    if (kind === 'agent') {
      list.append(new h.Element('button', 'far below'))
      h.notify(list, 'childList')
      await h.flushMicrotasks()
    } else {
      list.scrollTop += 5
      shift(-5)
      h.scroll(list)
    }

    // At t = 500 (past 410, before 1700), the press must still be held back.
    h.advance(250)
    expect(h.pointer('pointerdown', at(1), 50, 60)).toBe(false)

    // At t = 1710 (past 1700), it counts.
    h.advance(1210)
    expect(h.pointer('pointerdown', at(1), 50, 60)).toBe(true)
  })
}

test('a stale note from an earlier pointer place cannot erase a newer restPresses hold on the same line', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()

  // Agent brings line 1 under (50, 60) while rolling.
  h.advance(10)
  shift(40)
  h.notify(list, 'childList')
  await h.flushMicrotasks()
  h.pointer('pointerover', at(1), 50, 60)

  // Pointer moves 20 px horizontally on the same button -> aimed anew, old hold cleared.
  h.advance(10)
  h.pointer('pointermove', at(1), 70, 60)

  // Screen calls restPresses() at the new place (70, 60).
  h.advance(10)
  h.restPresses()

  // Unrelated mutation in the list triggers writeDown('agent').
  h.advance(10)
  list.append(new h.Element('button', 'far below'))
  h.notify(list, 'childList')
  await h.flushMicrotasks()

  // Press at (70, 60) must still be held back.
  h.advance(50)
  expect(h.pointer('pointerdown', at(1), 70, 60)).toBe(false)
})

test('a press on a wheel-brought line before scroll and pointerover counts', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  // Wheel scrolls the list so line 2 lies at (50, 60), but neither scroll nor pointerover has arrived.
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)

  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(true)
})

test('a press on a wheel-brought line after scroll but before its snapshot and pointerover counts', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  // Scroll has arrived, but the MessageChannel snapshot and pointerover have not.
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)

  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(true)
})

test('a press before pointerover still holds what an agent is known to have brought', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()

  // Agent brings line 0 under (50, 60) while the list is still rolling; no pointerover arrives.
  shift(80)
  h.notify(list, 'childList')
  await h.flushMicrotasks()

  // Even a small unheard wheel turn leaving line 0 there does not clear the known agent hold.
  h.wheel(list)
  list.scrollTop = 43
  shift(-3)

  h.advance(100)
  expect(h.pointer('pointerdown', at(0), 50, 60)).toBe(false)
  h.advance(310)
  expect(h.pointer('pointerdown', at(0), 50, 60)).toBe(true)
})

test('a press on a new control outside a rolling list before pointerover still waits', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()

  const over = h.root.append(new h.Element('button', 'Dialog button'))
  over.rect = { left: 0, right: 200, top: 40, bottom: 80 }
  expect(h.pointer('pointerdown', over, 50, 60)).toBe(false)
})

for (const hover of [false, true]) {
  test(`an unheard scroll cannot bring a button outside its list${hover ? ' with pointerover' : ''}`, async () => {
    const h = await harness()
    const { list, at, shift } = h.makeList('line', 6)
    h.pointer('pointerover', at(1), 50, 60)
    h.wheel(list)
    list.scrollTop = 40
    shift(-40)
    const over = h.root.append(new h.Element('button', 'Confirm'))
    over.rect = { left: 0, right: 200, top: 40, bottom: 80 }
    if (hover) h.pointer('pointerover', over, 50, 60)
    expect(h.pointer('pointerdown', over, 50, 60)).toBe(false)
  })
}

for (const where of ['dialog', 'menu', 'toast', 'page'] as const) {
  for (const heard of [false, true]) {
    test(`a page scroll${heard ? ' after its snapshot' : ' before it is heard'}: a button in the ${where}`, async () => {
      const h = await harness()
      const { list, at, shift } = h.makeList('line', 6)
      h.pointer('pointerover', at(1), 50, 60)
      h.wheel(list)
      h.root.scrollTop = 40
      shift(-40)
      const box = h.root.append(new h.Element('div'))
      if (where === 'toast') box.setAttribute('class', 'toast')
      else if (where !== 'page') box.setAttribute('role', where)
      const over = box.append(new h.Element('button', 'Confirm'))
      over.rect = { left: 0, right: 200, top: 40, bottom: 80 }
      if (heard) {
        h.scroll(h.doc)
        h.flushMessages()
      }
      expect(h.pointer('pointerdown', where === 'page' ? at(2) : over, 50, 60)).toBe(where === 'page')
    })
  }
}

test('a removed inner list cannot hide an unheard page scroll', async () => {
  const h = await harness()
  const { list, at } = h.makeList('line', 6)
  list.scrollTop = 40
  h.scroll(list)
  h.pointer('pointerover', at(1), 50, 60)
  const next = h.root.append(new h.Element('button', 'Next'))
  next.rect = { left: 0, right: 200, top: 120, bottom: 160 }
  h.wheel(list)
  list.remove()
  list.scrollTop = 0
  h.notify(h.root, 'childList')
  await h.flushMicrotasks()
  h.root.scrollTop = 80
  next.rect = { ...next.rect, top: 40, bottom: 80 }
  expect(h.pointer('pointerdown', next, 50, 60)).toBe(true)
})

test('a menu can bring its own line before the scroll is heard', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  list.setAttribute('role', 'menu')
  h.pointer('pointerover', at(1), 50, 60)
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(true)
})

test('moving away and back within one wide control does not bring back an agent hold after another list change', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()

  // Agent brings line 1 under (50, 60) while rolling.
  h.advance(10)
  shift(40)
  h.notify(list, 'childList')
  await h.flushMicrotasks()
  h.pointer('pointerover', at(1), 50, 60)

  // Pointer moves 50 px across the same wide button and then back to (50, 60).
  h.advance(10)
  h.pointer('pointermove', at(1), 100, 60)
  h.advance(10)
  h.pointer('pointermove', at(1), 50, 60)

  // An unrelated mutation in the list must not restore the cleared hold.
  h.advance(10)
  list.append(new h.Element('button', 'far below'))
  h.notify(list, 'childList')
  await h.flushMicrotasks()

  h.advance(50)
  expect(h.pointer('pointerdown', at(1), 50, 60)).toBe(true)
})

test('moving away and back before pointerover clears a noted hold in the list', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()

  // Agent brings line 0 under (50, 60) while the lines let the pointer through to the list ground.
  h.advance(10)
  shift(80)
  h.notify(list, 'childList')
  await h.flushMicrotasks()

  h.advance(10)
  h.pointer('pointermove', list, 100, 60)
  h.advance(10)
  h.pointer('pointermove', list, 50, 60)

  // Once the lines take the pointer again at (50, 60), the user has already aimed anew.
  h.advance(10)
  h.pointer('pointerover', at(0), 50, 60)
  expect(h.pointer('pointerdown', at(0), 50, 60)).toBe(true)
})

test('aiming anew on the list ground cannot clear a later restPresses', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()
  h.pointer('pointerover', list, 50, 60)
  shift(80)
  h.notify(list, 'childList')
  await h.flushMicrotasks()

  h.pointer('pointermove', list, 100, 60)
  h.flushFrame()
  h.flushFrame()
  h.restPresses()
  h.advance(310)
  h.pointer('pointerover', at(0), 100, 60)
  expect(h.pointer('pointerdown', at(0), 100, 60)).toBe(false)
  h.advance(1190)
  expect(h.pointer('pointerdown', at(0), 100, 60)).toBe(true)
})

test('a link that changes only its href while a list rolls holds for 0.4 s from the change, not 1.5 s from hover', async () => {
  const h = await harness()
  const list = h.root.append(new h.Element('div'))
  const makeLink = (href: string, label: string, i: number) => {
    const one = list.append(new h.Element('a', label))
    one.setAttribute('href', href)
    one.rect = { left: 0, right: 200, top: i * 40, bottom: (i + 1) * 40 }
    return one
  }
  const first = makeLink('#one', 'Link 1', 1)
  const second = makeLink('#two', 'Link 2', 2)
  h.pointer('pointerover', first, 50, 60)

  // Wheel rolls the list so link 2 lies at (50, 60).
  h.wheel(list)
  list.scrollTop = 40
  first.rect = { ...first.rect, top: 0, bottom: 40 }
  second.rect = { ...second.rect, top: 40, bottom: 80 }
  h.scroll(list)
  h.flushMessages()

  // Before hover reaches link 2, an agent changes only its href while the list is still rolling.
  second.setAttribute('href', '#other')
  h.notify(second, 'attributes', 'href')
  await h.flushMicrotasks()

  // The list finishes drawing, and WebKit reports link 2 at t = 200.
  h.flushFrame()
  h.flushFrame()
  h.advance(200)
  h.pointer('pointerover', second, 50, 60)

  // Held before 400 ms from the change, accepted right after 400 ms (well before 1.5 s from hover).
  h.advance(100)
  expect(h.pointer('pointerdown', second, 50, 60)).toBe(false)
  h.advance(110)
  expect(h.pointer('pointerdown', second, 50, 60)).toBe(true)
})

test('a link that changes only its href before hover still waits while the list is rolling', async () => {
  const h = await harness()
  const list = h.root.append(new h.Element('div'))
  const first = list.append(new h.Element('a', 'Link 1'))
  first.setAttribute('href', '#one')
  first.rect = { left: 0, right: 200, top: 40, bottom: 80 }
  const second = list.append(new h.Element('a', 'Link 2'))
  second.setAttribute('href', '#two')
  second.rect = { left: 0, right: 200, top: 80, bottom: 120 }
  h.pointer('pointerover', first, 50, 60)

  h.wheel(list)
  list.scrollTop = 40
  first.rect = { ...first.rect, top: 0, bottom: 40 }
  second.rect = { ...second.rect, top: 40, bottom: 80 }
  h.scroll(list)
  h.flushMessages()

  second.setAttribute('href', '#other')
  h.notify(second, 'attributes', 'href')
  await h.flushMicrotasks()

  // Hover arrives while the list is still drawing.
  h.pointer('pointerover', second, 50, 60)
  h.advance(100)
  expect(h.pointer('pointerdown', second, 50, 60)).toBe(false)
  h.advance(310)
  expect(h.pointer('pointerdown', second, 50, 60)).toBe(true)
})

for (const attribute of ['aria-label', 'data-key'] as const) {
  test(`a change to ${attribute} before hover waits 0.4 s from the change`, async () => {
    const h = await harness()
    const { list, at, shift } = h.makeList('line', 6, attribute === 'data-key' ? 'row' : undefined)
    const next = at(2)
    if (attribute === 'aria-label') {
      next.textContent = ''
      next.setAttribute(attribute, 'Open')
    }
    h.pointer('pointerover', at(1), 50, 60)
    h.wheel(list)
    list.scrollTop = 40
    shift(-40)
    h.scroll(list)
    h.flushMessages()
    next.setAttribute(attribute, attribute === 'data-key' ? 'line-8' : 'Close')
    h.notify(next, 'attributes', attribute)
    await h.flushMicrotasks()

    h.advance(100)
    h.pointer('pointerover', next, 50, 60)
    expect(h.pointer('pointerdown', next, 50, 60)).toBe(false)
    h.advance(310)
    expect(h.pointer('pointerdown', next, 50, 60)).toBe(true)
  })
}

for (const removed of [true, false]) {
  test(`a small move across a gap ${removed ? 'after the button disappears waits' : 'from bare ground counts'}`, async () => {
    const h = await harness()
    const first = h.root.append(new h.Element('button', 'First'))
    const next = h.root.append(new h.Element('button', 'Next'))
    first.rect = { left: 0, right: 60, top: 40, bottom: 80 }
    next.rect = { left: 61, right: 120, top: 40, bottom: 80 }
    if (!removed) first.remove()
    h.pointer('pointerover', removed ? first : h.root, 58, 60)
    if (removed) {
      first.remove()
      h.notify(h.root, 'childList')
      await h.flushMicrotasks()
      expect(h.isObserving(first)).toBe(false)
    }
    expect(h.doc.elementFromPoint(58, 60)).toBeNull()
    h.pointer('pointerover', next, 62, 60)
    expect(h.pointer('pointerdown', next, 62, 60)).toBe(!removed)
  })
}

test('a button in a row that the wheel brought takes the press, also if an agent changes the list before the page hears of the pointer', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6, 'row')
  const button = at(1).append(new h.Element('button', 'Open'))
  button.rect = { left: 0, right: 200, top: 66, bottom: 80 }
  h.pointer('pointerover', at(1), 50, 60)

  // The row still lies there after a short scroll, but its button lies on it now.
  h.wheel(list)
  list.scrollTop = 15
  shift(-15)
  button.rect = { left: 0, right: 200, top: 51, bottom: 65 }
  h.scroll(list)
  h.scrollEnd(list)
  h.flushMessages()
  h.flushFrame()
  h.flushFrame()

  // WebKit hasn't said yet what lies there.
  h.advance(50)
  at(4).append(new h.Element('span', 'Later'))
  h.notify(list, 'childList')
  await h.flushMicrotasks()
  h.pointer('pointerover', button, 50, 60)
  h.advance(100)
  expect(h.pointer('pointerdown', button, 50, 60)).toBe(true)
})

test('watching a button ignores changes inside another row', async () => {
  const h = await harness()
  const { at } = h.makeList('line', 6, 'row')
  const button = at(1).append(new h.Element('button', 'Open'))
  h.pointer('pointerover', button, 50, 60)
  at(2).append(new h.Element('span', 'Later'))
  h.notify(at(2), 'childList')
  await h.flushMicrotasks()
  expect(h.deliveries()).toBe(0)

  // The same parent tells of a changed key and of a button taken away.
  at(1).setAttribute('data-key', 'line-8')
  h.notify(at(1), 'attributes', 'data-key')
  await h.flushMicrotasks()
  expect(h.deliveries()).toBe(1)
  expect(h.pointer('pointerdown', button, 50, 60)).toBe(false)
  button.remove()
  h.notify(at(1), 'childList')
  await h.flushMicrotasks()
  expect(h.isObserving(button)).toBe(false)
})

test('a removed target loses its observer without another pointer event', async () => {
  const h = await harness()
  const { list, at } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)
  expect(h.isObserving(at(1))).toBe(true)
  list.remove()
  h.notify(h.root, 'childList')
  await h.flushMicrotasks()
  expect(h.isObserving(at(1))).toBe(false)
})

test('a noted list is forgotten one second after its last roll, even if removed without moving the pointer', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()
  list.remove()
  h.notify(h.root, 'childList')
  await h.flushMicrotasks()

  h.advance(500)
  expect(h.observations(list)).toContainEqual(expect.objectContaining({ subtree: true }))
  h.advance(500)
  expect(h.isObserving(list)).toBe(false)
  expect(h.isObserving(at(1))).toBe(false)

  const before = h.measures()
  list.append(new h.Element('button', 'late'))
  h.notify(list, 'childList')
  await h.flushMicrotasks()
  expect(h.measures()).toBe(before)
})

test('another wheel turn renews the note before the scroll is heard', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)
  h.wheel(list)
  list.scrollTop = 3
  shift(-3)
  h.scroll(list)
  h.flushMessages()
  h.flushFrame()
  h.flushFrame()

  h.advance(880)
  h.wheel(list)
  h.advance(20)
  shift(40)
  h.notify(list, 'childList')
  await h.flushMicrotasks()
  h.advance(80)
  list.scrollTop += 3
  shift(-3)
  h.advance(21)
  expect(h.observations(list)).toContainEqual(expect.objectContaining({ subtree: true }))
  expect(h.pointer('pointerdown', at(0), 50, 60)).toBe(false)
})

test('a known hold outlives the note and ends at its original time', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()
  // The second picture is late. The agent's line comes just before the note ends.
  h.flushFrame()
  h.advance(900)
  shift(80)
  h.notify(list, 'childList')
  await h.flushMicrotasks()
  h.advance(101)
  // Only the watch for removal remains, not the note about the whole list.
  expect(h.observations(list)).toEqual([{ childList: true }])
  expect(h.pointer('pointerdown', at(0), 50, 60)).toBe(false)
  h.advance(299)
  expect(h.pointer('pointerdown', at(0), 50, 60)).toBe(true)
})

test('a known hold survives expiry while the lines still let the pointer through', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()
  h.pointer('pointerover', list, 50, 60)
  h.doc.elementFromPoint = () => list
  h.advance(900)
  shift(80)
  h.notify(list, 'childList')
  await h.flushMicrotasks()

  // A last bit of rolling leaves that very line there. WebKit hasn't said so yet.
  list.scrollTop += 3
  shift(-3)
  h.advance(101)
  h.doc.elementFromPoint = () => at(0)
  expect(h.pointer('pointerdown', at(0), 50, 60)).toBe(false)
  h.advance(299)
  expect(h.pointer('pointerdown', at(0), 50, 60)).toBe(true)
})

for (const when of ['before scroll', 'before the snapshot', 'after drawing'] as const) {
  test(`a screen wait after the wheel survives a late arrival: ${when}`, async () => {
    const h = await harness()
    const { list, at, shift } = h.makeList('line', 6)
    h.pointer('pointerover', at(1), 50, 60)
    h.wheel(list)
    list.scrollTop = 40
    shift(-40)
    if (when !== 'before scroll') h.scroll(list)
    if (when === 'after drawing') {
      h.flushMessages()
      h.pointer('pointerover', list, 50, 60)
      h.flushFrame()
      h.flushFrame()
      h.advance(300)
    }
    h.restPresses()
    if (when === 'before the snapshot') h.flushMessages()
    h.advance(10)
    expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(false)
    h.advance(1490)
    expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(true)
  })
}

test('the wheel ends an earlier screen wait even when the note expires before hover', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)
  // The clock hasn't ticked between the two. Their order still counts.
  h.restPresses()
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()
  h.pointer('pointerover', list, 50, 60)
  h.flushFrame()
  h.flushFrame()
  h.advance(1200)
  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(true)
})

test('expiry cannot clear a screen wait that began after the scroll', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)
  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()
  h.pointer('pointerover', list, 50, 60)
  h.flushFrame()
  h.flushFrame()
  h.advance(930)
  h.restPresses()
  h.advance(80)
  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(false)
  h.advance(1420)
  expect(h.pointer('pointerdown', at(2), 50, 60)).toBe(true)
})

test('each roll begins the one-second note timer anew', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()

  h.advance(600)
  expect(h.observations(list)).toContainEqual(expect.objectContaining({ subtree: true }))

  // A second roll restarts the timer.
  h.wheel(list)
  list.scrollTop = 80
  shift(-40)
  h.scroll(list)
  h.flushMessages()

  h.advance(600)
  expect(h.observations(list)).toContainEqual(expect.objectContaining({ subtree: true }))
  h.advance(400)
  expect(h.observations(list)).toEqual([{ childList: true }])
})

test('once nothing is drawn, a pointer event on the same control ends the list note so later changes measure nothing', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  // A small scroll leaves line 1 under the pointer.
  h.wheel(list)
  list.scrollTop = 5
  shift(-5)
  h.scroll(list)
  h.flushMessages()
  h.flushFrame()
  h.flushFrame()

  h.pointer('pointermove', at(1), 52, 60)
  expect(h.observations(list)).toEqual([{ childList: true }])

  const before = h.measures()
  list.append(new h.Element('button', 'far below'))
  h.notify(list, 'childList')
  await h.flushMicrotasks()
  expect(h.measures()).toBe(before)
})

test('pointerdown on the same button ends a settled note before the row below comes to light', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6, 'row')
  const button = at(1).append(new h.Element('button', 'Details'))
  button.rect = { left: 10, right: 90, top: 45, bottom: 75 }
  h.pointer('pointerover', button, 50, 60)
  h.wheel(list)
  list.scrollTop = 3
  shift(-3)
  button.rect = { ...button.rect, top: 42, bottom: 72 }
  h.scroll(list)
  h.flushMessages()
  h.flushFrame()
  h.flushFrame()
  expect(h.pointer('pointerdown', button, 50, 60)).toBe(true)

  h.advance(550)
  button.remove()
  h.notify(at(1), 'childList')
  await h.flushMicrotasks()
  h.pointer('pointerover', at(1), 50, 60)
  expect(h.pointer('pointerdown', at(1), 50, 60)).toBe(false)
})

test('a pointer move on blank ground after drawing ends keeps the note until a line takes the pointer again', async () => {
  const h = await harness()
  const { list, at, shift } = h.makeList('line', 6)
  h.pointer('pointerover', at(1), 50, 60)

  h.wheel(list)
  list.scrollTop = 40
  shift(-40)
  h.scroll(list)
  h.flushMessages()

  // While rows let the pointer through, WebKit reports the list ground.
  h.pointer('pointerover', list, 50, 60)
  h.flushFrame()
  h.flushFrame()

  // Hand trembles slightly on the ground before the rows take the pointer again.
  h.pointer('pointermove', list, 52, 60)
  expect(h.observations(list)).toContainEqual(expect.objectContaining({ subtree: true }))

  h.pointer('pointerover', at(2), 52, 60)
  expect(h.pointer('pointerdown', at(2), 52, 60)).toBe(true)
})

/** As much of an element as `lineOf` asks: what it is, and what it stands in. */
class One {
  dataset: Record<string, string>
  role: string
  within: One | undefined
  constructor(role: string, key: string | null, within?: One) {
    this.role = role
    this.within = within
    this.dataset = key === null ? {} : { key }
  }
  closest(asked: string): One | null {
    expect(asked.startsWith('[data-key]:not(')).toBe(true)
    const isLeftOut = asked.includes(`[role=${this.role}]`)
    return this.dataset['key'] !== undefined && !isLeftOut ? this : (this.within?.closest(asked) ?? null)
  }
}
const line = (one: One) => lineOf(one as unknown as Element)

test('the line of a cell in a table is its row, and not the cell', () => {
  const row = new One('row', 'TST-14', new One('grid', null))
  const cell = new One('gridcell', 'TST-14:due', row)
  expect(line(cell)).toBe('TST-14')
  expect(line(new One('textbox', null, cell))).toBe('TST-14')
  expect(line(new One('rowheader', 'TST-14:title', row))).toBe('TST-14')
  expect(line(row)).toBe('TST-14')
})

test('a heading is in no line, and a line of a menu is one itself', () => {
  expect(line(new One('columnheader', 'due', new One('row', null, new One('grid', null))))).toBeNull()
  expect(line(new One('menuitemradio', '10', new One('menu', null)))).toBe('10')
  expect(lineOf(null)).toBeNull()
})
