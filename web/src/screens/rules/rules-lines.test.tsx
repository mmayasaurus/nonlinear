import { isValidElement, useState, type DependencyList, type EffectCallback, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DragAndDropOptions } from 'react-aria-components/useDragAndDrop'
import { afterEach, expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { PAUSE } from '../../parts/hanging.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { RuleView } from './made-of.ts'

interface PendingEffect {
  start: EffectCallback
  deps: DependencyList | undefined
  slot: { deps: DependencyList | undefined; stop: (() => void) | undefined; hasRun: boolean }
}
const { pendingEffects, pendingLayout, activeCleanups } = vi.hoisted(() => ({
  pendingEffects: [] as PendingEffect[],
  pendingLayout: [] as PendingEffect[],
  activeCleanups: new Set<{ stop: (() => void) | undefined }>(),
}))
const sameDeps = (a: DependencyList | undefined, b: DependencyList | undefined) =>
  a !== undefined && b !== undefined && a.length === b.length && a.every((one, i) => Object.is(one, b[i]))

vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>()
  const queue = (target: PendingEffect[]) => (start: EffectCallback, deps?: DependencyList) => {
    const slot = react.useRef<PendingEffect['slot']>({ deps: undefined, stop: undefined, hasRun: false }).current
    activeCleanups.add(slot)
    target.push({ start, deps, slot })
  }
  return {
    ...react,
    useEffect: queue(pendingEffects),
    useLayoutEffect: queue(pendingLayout),
    useEffectEvent: <F extends (...args: never[]) => unknown>(fn: F): F => {
      const ref = react.useRef(fn)
      ref.current = fn
      return react.useRef(((...args: never[]) => ref.current(...args)) as F).current
    },
  }
})

let latestDrag: DragAndDropOptions | undefined
vi.mock('react-aria-components/useDragAndDrop', () => ({
  useDragAndDrop: (options: DragAndDropOptions) => {
    latestDrag = options
    return { dragAndDropHooks: {} }
  },
}))

const { Rules } = await import('./rules.tsx')

const [team] = known.teams
if (!team) throw new Error('The made-up things have no team.')

const sampleRules: readonly [RuleView, RuleView, RuleView, RuleView] = [
  { id: 1, name: 'Chores go straight on', only_if: [], then: [{ leave_triage: { to: 'To do' } }], on: true, times: 0, switched_off: null },
  { id: 2, name: 'Database work', only_if: [], then: [{ leave_triage: { to: 'To do' } }], on: true, times: 0, switched_off: null },
  { id: 3, name: 'Website things', only_if: [], then: [{ leave_triage: { to: 'To do' } }], on: true, times: 0, switched_off: null },
  { id: 4, name: 'Texts can wait', only_if: [], then: [{ leave_triage: { to: 'Backlog' } }], on: true, times: 0, switched_off: null },
]

const [rule1, rule2, rule3, rule4] = sampleRules

function findClosest(start: FakeElement | null, selector: string): FakeElement | null {
  let cur = start
  while (cur) {
    // Also as `[data-key]:not(…)`, which leaves out the cells of a table. There are none here.
    if (selector.startsWith('[data-key]') && cur.dataset['key'] !== undefined) return cur
    if (selector.includes('[role=grid]') && cur.role === 'grid') return cur
    cur = cur.parent
  }
  return null
}

class FakeTarget extends EventTarget {
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    super.addEventListener(type, listener, typeof options === 'boolean' ? { capture: options } : options)
  }
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
    super.removeEventListener(type, listener, typeof options === 'boolean' ? { capture: options } : options)
  }
}

class FakeElement extends FakeTarget {
  tagName = 'DIV'
  dataset: Record<string, string> = {}
  parent: FakeElement | null = null
  children: FakeElement[] = []
  role: string | null = null
  isConnected = true
  onFocus?: () => void
  onBlur?: () => void

  append(child: FakeElement) {
    child.parent = this
    this.children.push(child)
    return child
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 0, height: 0 }
  }
  contains(node: unknown): boolean {
    let cur = node as FakeElement | null
    while (cur) {
      if (cur === this) return true
      cur = cur.parent
    }
    return false
  }
  getAttribute(name: string): string | null {
    return name === 'role' ? this.role : null
  }
  hasAttribute(): boolean {
    return false
  }
  matches(selector: string): boolean {
    return findClosest(this, selector) === this
  }
  closest(selector: string): FakeElement | null {
    return findClosest(this, selector)
  }
  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = []
    const walk = (node: FakeElement) => {
      for (const child of node.children) {
        if (selector === '[data-key]' && child.dataset['key'] !== undefined) out.push(child)
        walk(child)
      }
    }
    walk(this)
    return out
  }
  focus() {
    this.onFocus?.()
  }
  blur() {
    this.onBlur?.()
  }
  scrollIntoView() {
    // Nothing to scroll in a unit test.
  }
}

class FakeInput extends FakeElement {
  type: string
  constructor(type: string) {
    super()
    this.tagName = 'INPUT'
    this.type = type
  }
}

function findBoxRef(node: ReactNode): { current: unknown } | undefined {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) {
      const found = findBoxRef(child)
      if (found) return found
    }
    return undefined
  }
  if (!isValidElement<{ className?: string; ref?: { current: unknown }; children?: ReactNode }>(node)) return undefined
  if (node.props.className === 'rules-box' && node.props.ref) return node.props.ref
  return findBoxRef(node.props.children)
}

function setupDom() {
  const win = new FakeTarget()
  const body = new FakeElement()
  body.tagName = 'BODY'
  const main = new FakeElement()
  main.tagName = 'MAIN'
  body.append(main)
  const box = new FakeElement()
  main.append(box)
  const grid = new FakeElement()
  grid.role = 'grid'
  box.append(grid)

  const doc: { body: FakeElement; activeElement: FakeElement; querySelector: (selector: string) => FakeElement | null } = {
    body,
    activeElement: body,
    querySelector: (selector: string) => (selector === 'main' ? main : null),
  }

  const rows = new Map<string, { row: FakeElement; toggle: FakeInput }>()
  const rowOf = (key: string) => {
    const found = rows.get(key)
    if (!found) throw new Error(`Row ${key} not found.`)
    return found
  }
  const syncRows = (rules: readonly RuleView[]) => {
    for (const { row } of rows.values()) row.isConnected = false
    grid.children = []
    rows.clear()
    for (const one of rules) {
      const key = String(one.id)
      const row = new FakeElement()
      row.role = 'row'
      row.dataset['key'] = key
      const toggle = new FakeInput('checkbox')
      row.append(toggle)
      row.onFocus = () => { focus(row) }
      toggle.onFocus = () => { focus(toggle) }
      row.onBlur = () => { doc.activeElement = body }
      toggle.onBlur = () => { doc.activeElement = body }
      grid.append(row)
      rows.set(key, { row, toggle })
    }
    if (!doc.activeElement.isConnected) doc.activeElement = body
  }

  const withTarget = (event: Event, target: FakeElement, extra: Record<string, unknown> = {}) => {
    Object.defineProperty(event, 'target', { value: target, configurable: true })
    return Object.assign(event, extra)
  }

  const focus = (target: FakeElement) => {
    const relatedTarget = doc.activeElement
    doc.activeElement = target
    box.dispatchEvent(withTarget(new Event('focusin'), target, { relatedTarget }))
    win.dispatchEvent(withTarget(new Event('focusin'), target, { relatedTarget }))
  }

  const press = (key: string) => {
    const event = withTarget(new Event('keydown', { cancelable: true }), doc.activeElement, {
      key,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
    })
    win.dispatchEvent(event)
    return event.defaultPrevented
  }

  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  vi.stubGlobal('Node', FakeElement)
  vi.stubGlobal('Element', FakeElement)
  vi.stubGlobal('HTMLElement', FakeElement)
  vi.stubGlobal('HTMLInputElement', FakeInput)
  vi.stubGlobal('HTMLTextAreaElement', class extends FakeElement {})
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0))
  vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => { clearTimeout(id) })

  return { box, doc, rowOf, syncRows, focus, press }
}

function flush(list: PendingEffect[]) {
  for (const { start, deps, slot } of list.splice(0)) {
    if (slot.hasRun && sameDeps(slot.deps, deps)) continue
    slot.stop?.()
    slot.deps = deps
    slot.hasRun = true
    const stop = start()
    slot.stop = typeof stop === 'function' ? stop : undefined
  }
}

function cleanupAll() {
  for (const slot of activeCleanups) {
    slot.stop?.()
    slot.stop = undefined
  }
  activeCleanups.clear()
  pendingEffects.length = 0
  pendingLayout.length = 0
}

afterEach(() => {
  cleanupAll()
  latestDrag = undefined
  vi.advanceTimersByTime(PAUSE)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('Space on a newly focused rule switch waits 0.4s after another window removes or reorders a rule', () => {
  vi.useFakeTimers()
  for (const nextRules of [
    sampleRules.filter((one) => one.id !== 2),
    [rule1, rule3, rule2, rule4],
  ]) {
    const { box, rowOf, syncRows, focus, press } = setupDom()
    let step = 0
    let held: boolean | undefined
    let afterPause: boolean | undefined

    function Harness() {
      const [rules, setRules] = useState<readonly RuleView[]>(sampleRules)
      syncRows(rules)
      const tree = Rules({
        team: team as TeamView,
        known,
        types: ['docs'],
        areas: [],
        tabs: [],
        rules,
        timesHref: ({ id }) => `#rule-${String(id)}`,
        onSave: () => Promise.resolve(5),
        onTurn: () => Promise.resolve(),
        onMove: () => Promise.resolve(),
        tried: null,
        onTry: () => undefined,
        handOns: 3,
        onHandOns: () => Promise.resolve(),
        useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
        write: () => undefined,
      })
      const ref = findBoxRef(tree)
      if (ref) ref.current = box
      flush(pendingLayout)
      flush(pendingEffects)

      if (step === 0) {
        step = 1
        focus(rowOf('1').row)
        vi.advanceTimersByTime(PAUSE)
        // Another window changes the list.
        setRules(nextRules)
      } else if (step === 1) {
        step = 2
        vi.advanceTimersByTime(50)
        // Focus lands on rule 3 and immediately moves to its switch.
        focus(rowOf('3').row)
        focus(rowOf('3').toggle)
        held = press(' ')
        vi.advanceTimersByTime(PAUSE)
        afterPause = press(' ')
      }
      return null
    }

    renderToStaticMarkup(<Harness />)
    expect(held).toBe(true)
    expect(afterPause).toBe(false)
    cleanupAll()
  }
})

test('a reorder made in this window does not hold back keys on the rules list', () => {
  vi.useFakeTimers()
  const { box, rowOf, syncRows, focus, press } = setupDom()
  let step = 0
  let immediate: boolean | undefined

  function Harness() {
    const tree = Rules({
      team: team as TeamView,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules: sampleRules,
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: () => Promise.resolve(5),
      onTurn: () => Promise.resolve(),
      onMove: () => new Promise(() => undefined),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: () => Promise.resolve(),
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      write: () => undefined,
    })
    syncRows(step === 0 ? sampleRules : [rule4, rule1, rule2, rule3])
    const ref = findBoxRef(tree)
    if (ref) ref.current = box
    flush(pendingLayout)
    flush(pendingEffects)

    if (step === 0) {
      step = 1
      focus(rowOf('4').row)
      vi.advanceTimersByTime(PAUSE)
      // Reorder rule 4 before rule 1 locally via drag-and-drop.
      latestDrag?.onReorder?.({
        keys: new Set([4]),
        target: { type: 'item', key: 1, dropPosition: 'before' },
        dropOperation: 'move',
      })
    } else if (step === 1) {
      step = 2
      vi.advanceTimersByTime(50)
      focus(rowOf('1').toggle)
      immediate = press(' ')
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(immediate).toBe(false)
})

test('when another window removes the focused rule, focus moves to the next rule and keys rest', () => {
  vi.useFakeTimers()
  const { box, doc, rowOf, syncRows, focus, press } = setupDom()
  let step = 0
  let focusedKey: string | undefined
  let held: boolean | undefined
  let afterPause: boolean | undefined

  function Harness() {
    const [rules, setRules] = useState<readonly RuleView[]>(sampleRules)
    syncRows(rules)
    const tree = Rules({
      team: team as TeamView,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules,
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: () => Promise.resolve(5),
      onTurn: () => Promise.resolve(),
      onMove: () => Promise.resolve(),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: () => Promise.resolve(),
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      write: () => undefined,
    })
    const ref = findBoxRef(tree)
    if (ref) ref.current = box
    flush(pendingLayout)
    flush(pendingEffects)

    if (step === 0) {
      step = 1
      focus(rowOf('2').toggle)
      vi.advanceTimersByTime(PAUSE)
      setRules(sampleRules.filter((one) => one.id !== 2))
    } else if (step === 1) {
      step = 2
      focusedKey = doc.activeElement.dataset['key']
      held = press(' ')
      vi.advanceTimersByTime(PAUSE)
      afterPause = press(' ')
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(focusedKey).toBe('3')
  expect(held).toBe(true)
  expect(afterPause).toBe(false)
})

test('after a local reorder, a subsequent external move of the same rule still triggers the 0.4s guard', () => {
  vi.useFakeTimers()
  const { box, rowOf, syncRows, focus, press } = setupDom()
  const reordered = [rule4, rule1, rule2, rule3]
  const external = [rule1, rule4, rule2, rule3]
  let step = 0
  let heldAfterExternal: boolean | undefined
  let afterPause: boolean | undefined

  function Harness() {
    const [rules, setRules] = useState<readonly RuleView[]>(sampleRules)
    const displayed = step === 1 ? reordered : rules
    syncRows(displayed)
    const tree = Rules({
      team: team as TeamView,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules,
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: () => Promise.resolve(5),
      onTurn: () => Promise.resolve(),
      onMove: () => new Promise(() => undefined),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: () => Promise.resolve(),
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      write: () => undefined,
    })
    const ref = findBoxRef(tree)
    if (ref) ref.current = box
    flush(pendingLayout)
    flush(pendingEffects)

    if (step === 0) {
      step = 1
      focus(rowOf('4').row)
      vi.advanceTimersByTime(PAUSE)
      latestDrag?.onReorder?.({
        keys: new Set([4]),
        target: { type: 'item', key: 1, dropPosition: 'before' },
        dropOperation: 'move',
      })
    } else if (step === 1) {
      step = 2
      vi.advanceTimersByTime(50)
      // Another window removes rule 2 while our optimistic move of rule 4 is active.
      setRules(external.filter((one) => one.id !== 2))
    } else if (step === 2) {
      step = 3
      vi.advanceTimersByTime(50)
      focus(rowOf('1').toggle)
      heldAfterExternal = press(' ')
      vi.advanceTimersByTime(PAUSE)
      afterPause = press(' ')
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(heldAfterExternal).toBe(true)
  expect(afterPause).toBe(false)
})
