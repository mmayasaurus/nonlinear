import type { DependencyList, EffectCallback, KeyboardEvent as ReactKeyboardEvent, ReactElement, RefObject } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { PAUSE } from '../../parts/hanging.ts'
import { lineOf } from '../../parts/press.ts'
import { Grid } from './grid.tsx'
import type { CellChange } from './made-of.ts'
import type { Rows } from './rows.ts'

// Run React hooks and effects directly in Node against a minimal DOM tree matching React Aria Table.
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
let needsRedraw = false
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
          if (isDrawing) needsRedraw = true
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

class FakeNode extends EventTarget {
  parentElement: FakeNode | null = null
  children: FakeNode[] = []
  role = ''
  tagName = 'DIV'
  dataset: Record<string, string> = {}
  isConnected = true
  isContentEditable = false

  append(...kids: FakeNode[]) {
    for (const kid of kids) {
      kid.parentElement = this
      this.children.push(kid)
    }
  }
  contains(node: unknown): boolean {
    if (node === this) return true
    return this.children.some((kid) => kid.contains(node))
  }
  matches(selector: string): boolean {
    return selector.split(',').some((part) => {
      const s = part.trim()
      if (s === '[data-key]') return 'key' in this.dataset
      if (s === '[role=row][data-key]') return this.role === 'row' && 'key' in this.dataset
      if (s === '[role=gridcell]') return this.role === 'gridcell'
      if (s === '[role=rowheader]') return this.role === 'rowheader'
      if (s === '[role=grid]') return this.role === 'grid'
      if (s === '[role=treegrid]') return this.role === 'treegrid'
      if (s === '[data-cell]') return 'cell' in this.dataset
      if (s === '[data-column-index]') return 'columnIndex' in this.dataset
      return false
    })
  }
  closest(selector: string): FakeNode | null {
    if (this.matches(selector)) return this
    let at = this.parentElement
    while (at) {
      if (at.matches(selector)) return at
      at = at.parentElement
    }
    return null
  }
  querySelector(selector: string): FakeNode | null {
    return this.querySelectorAll(selector)[0] ?? null
  }
  querySelectorAll(selector: string): FakeNode[] {
    const out: FakeNode[] = []
    const walk = (node: FakeNode) => {
      for (const kid of node.children) {
        if (kid.matches(selector)) out.push(kid)
        walk(kid)
      }
    }
    walk(this)
    return out
  }
  hasAttribute() { return false }
  scrollIntoView() { /* noop */ }
  focus() {
    const prev = fakeDoc.activeElement
    fakeDoc.activeElement = this
    this.bubbleFocus('focusin', prev)
  }
  blur() {
    if (fakeDoc.activeElement === this) fakeDoc.activeElement = fakeDoc.body
  }
  bubbleFocus(type: string, relatedTarget: FakeNode | null) {
    const event = Object.assign(new Event(type), { relatedTarget })
    Object.defineProperty(event, 'target', { value: this })
    fakeWin.dispatchEvent(event)
    this.dispatchEvent(event)
    let at = this.parentElement
    while (at) {
      at.dispatchEvent(event)
      at = at.parentElement
    }
  }
}

class FakeInput extends FakeNode {
  override tagName = 'INPUT'
  type = 'text'
}

class FakeWindow {
  private readonly listeners = new Map<string, Set<EventListenerOrEventListenerObject>>()
  addEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
    if (!listener) return
    const its = this.listeners.get(type)
    if (its) its.add(listener)
    else this.listeners.set(type, new Set([listener]))
  }
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
    if (!listener) return
    this.listeners.get(type)?.delete(listener)
  }
  dispatchEvent(event: Event) {
    for (const listener of [...(this.listeners.get(event.type) ?? [])]) {
      if (typeof listener === 'function') listener(event)
      else listener.handleEvent(event)
    }
    return !event.defaultPrevented
  }
}

let fakeWin: FakeWindow
let fakeDoc: { activeElement: FakeNode | null; body: FakeNode; querySelector: () => null }

function setupGlobals() {
  fakeWin = new FakeWindow()
  const body = new FakeNode()
  body.tagName = 'BODY'
  fakeDoc = { activeElement: body, body, querySelector: () => null }
  vi.stubGlobal('window', fakeWin)
  vi.stubGlobal('document', fakeDoc)
  vi.stubGlobal('Element', FakeNode)
  vi.stubGlobal('HTMLElement', FakeNode)
  vi.stubGlobal('HTMLInputElement', FakeInput)
  vi.stubGlobal('HTMLTextAreaElement', class extends FakeNode {})
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
}

function buildTable(box: FakeNode, ids: readonly string[], rows: Rows) {
  if (fakeDoc.activeElement && box.contains(fakeDoc.activeElement)) fakeDoc.activeElement = fakeDoc.body
  box.children = []
  const grid = new FakeNode()
  grid.role = 'grid'
  box.append(grid)
  const cells = new Map<string, FakeNode>()
  for (const [i, id] of ids.entries()) {
    const tr = new FakeNode()
    tr.role = 'row'
    tr.dataset['key'] = id
    const count = rows[i]?.length ?? 0
    for (let col = 0; col < count; col++) {
      const td = new FakeNode()
      td.role = col === 0 ? 'rowheader' : 'gridcell'
      td.dataset['key'] = `react-aria-${id}-${String(col)}`
      td.dataset['columnIndex'] = String(col + 1)
      const span = new FakeNode()
      span.dataset['cell'] = `${String(i)}:${String(col)}`
      td.append(span)
      tr.append(td)
      cells.set(`${String(i)}:${String(col)}`, td)
    }
    grid.append(tr)
  }
  return cells
}

function resetHooks() {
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

afterEach(() => {
  resetHooks()
  if (vi.isFakeTimers()) vi.advanceTimersByTime(PAUSE * 2)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('lineOf identifies a table cell by its row data-key rather than the cell key', () => {
  setupGlobals()
  const box = new FakeNode()
  const cells = buildTable(box, ['r0', 'r1'], [['Internet', '45'], ['Phone', '20']])
  const cell = cells.get('1:1') as unknown as Element
  expect(lineOf(cell)).toBe('r1')
})

type GridTree = ReactElement<{ ref: RefObject<unknown>; onKeyDownCapture: (event: ReactKeyboardEvent) => void }>

const takeRedraw = () => {
  const dirty = needsRedraw
  needsRedraw = false
  return dirty
}

function renderGrid(rows: Rows, changes: readonly CellChange[], onChanges: (next: readonly CellChange[]) => void): GridTree | undefined {
  let tree: GridTree | undefined
  do {
    needsRedraw = false
    isDrawing = true
    indices = { state: 0, ref: 0, memo: 0, effect: 0, layout: 0, event: 0 }
    function Host() {
      tree = Grid({ name: 'costs.csv', heading: ['What', 'How much'], rows, changes, onChanges }) as GridTree
      return null
    }
    renderToStaticMarkup(<Host />)
    isDrawing = false
  } while (takeRedraw())
  return tree
}

test('removing the focused row while no editor is open rests keys that would clear or edit the neighbor', () => {
  vi.useFakeTimers()
  setupGlobals()
  const box = new FakeNode()
  const initial: Rows = [['Internet', '45'], ['Phone', '20'], ['Music', '11']]
  let currentRows: Rows = initial
  let currentChanges: readonly CellChange[] = []
  const onChanges = vi.fn((next: readonly CellChange[]) => {
    currentChanges = next
  })
  let onKeyDownCapture: ((event: ReactKeyboardEvent) => void) | undefined
  let cells = buildTable(box, ['r0', 'r1', 'r2'], initial)

  const draw = () => {
    const tree = renderGrid(currentRows, currentChanges, onChanges)
    if (tree) {
      tree.props.ref.current = box
      onKeyDownCapture = tree.props.onKeyDownCapture
    }
    for (const run of queuedLayouts.splice(0)) run()
    for (const run of queuedEffects.splice(0)) run()
  }
  rerender = draw
  draw()

  // Focus Phone's cell (1:1) and wait longer than PAUSE so it is seen.
  cells.get('1:1')?.focus()
  vi.advanceTimersByTime(PAUSE + 100)

  const pressKey = (key: string) => {
    const target = fakeDoc.activeElement ?? box
    const state = { stopped: false }
    const nativeEvent = Object.assign(new Event('keydown', { cancelable: true }), { key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false })
    Object.defineProperty(nativeEvent, 'target', { value: target })
    nativeEvent.stopPropagation = () => { state.stopped = true }
    fakeWin.dispatchEvent(nativeEvent)
    const winStopped = state.stopped
    if (!state.stopped) {
      onKeyDownCapture?.({
        key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false,
        target: target as unknown as EventTarget,
        preventDefault: () => { nativeEvent.preventDefault() },
        stopPropagation: () => { state.stopped = true },
      } as unknown as ReactKeyboardEvent)
    }
    return { prevented: nativeEvent.defaultPrevented, winStopped }
  }

  // Another program removes Phone; React Aria hands focus to Music (now row 1, r2).
  currentRows = [['Internet', '45'], ['Music', '11']]
  cells = buildTable(box, ['r0', 'r2'], currentRows)
  cells.get('1:1')?.focus()
  draw()

  // Immediately pressing Backspace or a letter must be held back and not clear/replace Music's cell.
  expect(pressKey('Backspace').prevented).toBe(true)
  expect(pressKey('9').prevented).toBe(true)
  expect(onChanges).not.toHaveBeenCalled()

  // Arrow navigation is not blocked, and extends the rest pause.
  expect(pressKey('ArrowDown').prevented).toBe(false)
  vi.advanceTimersByTime(PAUSE - 50)
  expect(pressKey('Backspace').prevented).toBe(true)
  expect(onChanges).not.toHaveBeenCalled()

  // After a full PAUSE with no keys, Backspace clears the seen cell.
  vi.advanceTimersByTime(PAUSE + 50)
  pressKey('Backspace')
  expect(onChanges).toHaveBeenCalledTimes(1)
  expect(currentChanges[0]?.to).toBe('')
})

test('inserting a row above rests keys on a newly arrived cell for PAUSE, while arrowing inside an input does not block Enter', () => {
  vi.useFakeTimers()
  setupGlobals()
  const box = new FakeNode()
  const initial: Rows = [['Internet', '45'], ['Phone', '20'], ['Music', '11']]
  let currentRows: Rows = initial
  let currentChanges: readonly CellChange[] = []
  const onChanges = vi.fn((next: readonly CellChange[]) => {
    currentChanges = next
  })
  let onKeyDownCapture: ((event: ReactKeyboardEvent) => void) | undefined
  let cells = buildTable(box, ['r0', 'r1', 'r2'], initial)

  const draw = () => {
    const tree = renderGrid(currentRows, currentChanges, onChanges)
    if (tree) {
      tree.props.ref.current = box
      onKeyDownCapture = tree.props.onKeyDownCapture
    }
    for (const run of queuedLayouts.splice(0)) run()
    for (const run of queuedEffects.splice(0)) run()
  }
  rerender = draw
  draw()

  cells.get('1:1')?.focus()
  vi.advanceTimersByTime(PAUSE + 100)

  const pressKey = (key: string) => {
    const target = fakeDoc.activeElement ?? box
    const state = { stopped: false }
    const nativeEvent = Object.assign(new Event('keydown', { cancelable: true }), { key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false })
    Object.defineProperty(nativeEvent, 'target', { value: target })
    nativeEvent.stopPropagation = () => { state.stopped = true }
    fakeWin.dispatchEvent(nativeEvent)
    if (!state.stopped) {
      onKeyDownCapture?.({
        key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false,
        target: target as unknown as EventTarget,
        preventDefault: () => { nativeEvent.preventDefault() },
        stopPropagation: () => { state.stopped = true },
      } as unknown as ReactKeyboardEvent)
    }
    return nativeEvent.defaultPrevented
  }

  // Another program inserts Rent at row 0.
  currentRows = [['Rent', '900'], ...initial]
  cells = buildTable(box, ['r3', 'r0', 'r1', 'r2'], currentRows)
  draw()

  // Immediately moving up to an unseen row and pressing Backspace must be held back.
  expect(pressKey('ArrowUp')).toBe(false)
  cells.get('1:1')?.focus()
  expect(pressKey('Backspace')).toBe(true)
  expect(onChanges).not.toHaveBeenCalled()

  // Wait PAUSE, open an editor with Enter, then arrow left inside the <input> after another insert: Enter must still go through.
  vi.advanceTimersByTime(PAUSE + 50)
  expect(pressKey('Enter')).toBe(true)
  currentRows = [['Tax', '100'], ...currentRows]
  cells = buildTable(box, ['r4', 'r3', 'r0', 'r1', 'r2'], currentRows)
  const cell = cells.get('2:1')
  const input = new FakeInput()
  cell?.append(input)
  draw()
  input.focus()
  expect(pressKey('ArrowLeft')).toBe(false)
  expect(pressKey('Enter')).toBe(false)
})

test('when useLines moves focus after a focused row disappears, it keeps the same column and rests keys', () => {
  vi.useFakeTimers()
  setupGlobals()
  const box = new FakeNode()
  const initial: Rows = [['Internet', '45'], ['Phone', '20'], ['Music', '11']]
  let currentRows: Rows = initial
  const onChanges = vi.fn()
  let onKeyDownCapture: ((event: ReactKeyboardEvent) => void) | undefined
  let cells = buildTable(box, ['r0', 'r1', 'r2'], initial)

  const draw = () => {
    const tree = renderGrid(currentRows, [], onChanges)
    if (tree) {
      tree.props.ref.current = box
      onKeyDownCapture = tree.props.onKeyDownCapture
    }
    for (const run of queuedLayouts.splice(0)) run()
    for (const run of queuedEffects.splice(0)) run()
  }
  rerender = draw
  draw()

  // Focus column 1 of Phone (r1), then remove Phone before focus has moved to the neighbor.
  cells.get('1:1')?.focus()
  vi.advanceTimersByTime(PAUSE + 100)
  currentRows = [['Internet', '45'], ['Music', '11']]
  cells = buildTable(box, ['r0', 'r2'], currentRows)
  draw()

  // Focus lands on the same column (1:1) of Music (r2), not on the row element, and Backspace rests.
  expect(fakeDoc.activeElement).toBe(cells.get('1:1'))
  const target = fakeDoc.activeElement ?? box
  const state = { stopped: false }
  const nativeEvent = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Backspace', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false })
  Object.defineProperty(nativeEvent, 'target', { value: target })
  nativeEvent.stopPropagation = () => { state.stopped = true }
  fakeWin.dispatchEvent(nativeEvent)
  if (!state.stopped) onKeyDownCapture?.({ key: 'Backspace', target, preventDefault: () => undefined, stopPropagation: () => undefined } as unknown as ReactKeyboardEvent)
  expect(state.stopped).toBe(true)
  expect(onChanges).not.toHaveBeenCalled()
})
