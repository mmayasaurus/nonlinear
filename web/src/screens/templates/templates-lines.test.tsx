import { isValidElement, useState, type DependencyList, type EffectCallback, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { PAUSE } from '../../parts/hanging.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { TemplateView } from './made-of.ts'
import { emptyShape } from './words.ts'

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

const { Templates } = await import('./templates.tsx')

const [team] = known.teams
if (!team) throw new Error('The made-up things have no team.')

const items: TemplateView[] = [
  { id: 1, name: 'Found on the way', default_for: 'agents', used: 2, body: { issue: { ...emptyShape, title: 'First' } } },
  { id: 2, name: 'Bug', default_for: 'nobody', used: 1, body: { issue: { ...emptyShape, kind: 'bug' } } },
  { id: 3, name: 'Feature', default_for: 'nobody', used: 0, body: { issue: { ...emptyShape, kind: 'feature' } } },
]

function findClosest(start: FakeElement | null, selector: string): FakeElement | null {
  let cur = start
  while (cur) {
    // Also as `[data-key]:not(…)`, which leaves out the cells of a table. There are none here.
    if (selector.startsWith('[data-key]') && cur.dataset['key'] !== undefined) return cur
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
  getAttribute(): string | null {
    return null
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

function findNavRef(node: ReactNode): { current: unknown } | undefined {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) {
      const found = findNavRef(child)
      if (found) return found
    }
    return undefined
  }
  if (!isValidElement<{ className?: string; ref?: { current: unknown }; children?: ReactNode }>(node)) return undefined
  if (node.props.className === 'templates-list' && node.props.ref) return node.props.ref
  return findNavRef(node.props.children)
}

function findLineKeys(node: ReactNode, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) findLineKeys(child, out)
    return out
  }
  if (!isValidElement<{ className?: string; 'data-key'?: string; children?: ReactNode }>(node)) return out
  if (node.props.className === 'templates-line' && node.props['data-key'] !== undefined) out.push(node.props['data-key'])
  return findLineKeys(node.props.children, out)
}

function findOnTrash(node: ReactNode): (() => void) | undefined {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) {
      const found = findOnTrash(child)
      if (found) return found
    }
    return undefined
  }
  if (!isValidElement<{ template?: TemplateView; onTrash?: () => void; children?: ReactNode }>(node)) return undefined
  if (node.props.template && typeof node.props.onTrash === 'function') return node.props.onTrash
  return findOnTrash(node.props.children)
}

function setupDom() {
  const win = new FakeTarget()
  const body = new FakeElement()
  body.tagName = 'BODY'
  const main = new FakeElement()
  main.tagName = 'MAIN'
  body.append(main)
  const nav = new FakeElement()
  nav.tagName = 'NAV'
  main.append(nav)

  const doc: { body: FakeElement; activeElement: FakeElement; querySelector: (selector: string) => FakeElement | null } = {
    body,
    activeElement: body,
    querySelector: (selector: string) => (selector === 'main' ? main : null),
  }

  const lines = new Map<string, FakeElement>()
  const lineOf = (key: string) => {
    const found = lines.get(key)
    if (!found) throw new Error(`Line ${key} not found.`)
    return found
  }
  const syncLines = (templates: readonly TemplateView[]) => {
    for (const line of lines.values()) line.isConnected = false
    nav.children = []
    lines.clear()
    for (const one of templates) {
      const key = String(one.id)
      const button = new FakeElement()
      button.tagName = 'BUTTON'
      button.dataset['key'] = key
      button.onFocus = () => { focus(button) }
      button.onBlur = () => { doc.activeElement = body }
      nav.append(button)
      lines.set(key, button)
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
    nav.dispatchEvent(withTarget(new Event('focusin'), target, { relatedTarget }))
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
  vi.stubGlobal('HTMLInputElement', class extends FakeElement {})
  vi.stubGlobal('HTMLTextAreaElement', class extends FakeElement {})
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0))
  vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => { clearTimeout(id) })

  return { nav, doc, lineOf, syncLines, focus, press }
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

afterEach(() => {
  for (const slot of activeCleanups) {
    slot.stop?.()
    slot.stop = undefined
  }
  activeCleanups.clear()
  pendingEffects.length = 0
  pendingLayout.length = 0
  vi.advanceTimersByTime(PAUSE)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('when another window removes the focused template, focus moves to the next template and Enter waits 0.4s', () => {
  vi.useFakeTimers()
  const { nav, doc, lineOf, syncLines, focus, press } = setupDom()
  let step = 0
  let focusedKey: string | undefined
  let held: boolean | undefined
  let afterPause: boolean | undefined

  function Harness() {
    const [templates, setTemplates] = useState<readonly TemplateView[]>(items)
    syncLines(templates)
    const tree = Templates({
      team: team as TeamView,
      tabs: [],
      known,
      types: ['bug'],
      estimates: [],
      templates,
      open: 1,
      onOpen: () => undefined,
      onSave: () => Promise.resolve(),
      onNew: () => Promise.resolve(4),
      onTrash: () => Promise.resolve(),
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      useAllDrafts: () => [],
      write: () => undefined,
    })
    const ref = findNavRef(tree)
    if (ref) ref.current = nav
    flush(pendingLayout)
    flush(pendingEffects)

    if (step === 0) {
      step = 1
      expect(findLineKeys(tree)).toEqual(['1', '2', '3'])
      focus(lineOf('1'))
      vi.advanceTimersByTime(PAUSE)
      setTemplates(items.filter((one) => one.id !== 1))
    } else if (step === 1) {
      step = 2
      focusedKey = doc.activeElement.dataset['key']
      held = press('Enter')
      vi.advanceTimersByTime(PAUSE)
      afterPause = press('Enter')
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(focusedKey).toBe('2')
  expect(held).toBe(true)
  expect(afterPause).toBe(false)
})

test('Enter on a newly focused template waits 0.4s after another window removes a template', () => {
  vi.useFakeTimers()
  const { nav, lineOf, syncLines, focus, press } = setupDom()
  let step = 0
  let held: boolean | undefined
  let afterPause: boolean | undefined

  function Harness() {
    const [templates, setTemplates] = useState<readonly TemplateView[]>(items)
    syncLines(templates)
    const tree = Templates({
      team: team as TeamView,
      tabs: [],
      known,
      types: ['bug'],
      estimates: [],
      templates,
      open: 1,
      onOpen: () => undefined,
      onSave: () => Promise.resolve(),
      onNew: () => Promise.resolve(4),
      onTrash: () => Promise.resolve(),
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      useAllDrafts: () => [],
      write: () => undefined,
    })
    const ref = findNavRef(tree)
    if (ref) ref.current = nav
    flush(pendingLayout)
    flush(pendingEffects)

    if (step === 0) {
      step = 1
      focus(lineOf('1'))
      vi.advanceTimersByTime(PAUSE)
      setTemplates(items.filter((one) => one.id !== 2))
    } else if (step === 1) {
      step = 2
      vi.advanceTimersByTime(50)
      focus(lineOf('3'))
      held = press('Enter')
      vi.advanceTimersByTime(PAUSE)
      afterPause = press('Enter')
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(held).toBe(true)
  expect(afterPause).toBe(false)
})

test('putting a template in the trash in this window does not hold back keys on the template list', () => {
  vi.useFakeTimers()
  const { nav, lineOf, syncLines, focus, press } = setupDom()
  let step = 0
  let immediate: boolean | undefined

  function Harness() {
    const [templates, setTemplates] = useState<readonly TemplateView[]>(items)
    syncLines(templates)
    const tree = Templates({
      team: team as TeamView,
      tabs: [],
      known,
      types: ['bug'],
      estimates: [],
      templates,
      open: 1,
      onOpen: () => undefined,
      onSave: () => Promise.resolve(),
      onNew: () => Promise.resolve(4),
      onTrash: (id) => {
        setTemplates((all) => all.filter((one) => one.id !== id))
        return Promise.resolve()
      },
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      useAllDrafts: () => [],
      write: () => undefined,
    })
    const ref = findNavRef(tree)
    if (ref) ref.current = nav
    flush(pendingLayout)
    flush(pendingEffects)

    if (step === 0) {
      step = 1
      focus(lineOf('2'))
      vi.advanceTimersByTime(PAUSE)
      const onTrash = findOnTrash(tree)
      if (!onTrash) throw new Error('OneTemplate.onTrash not found.')
      onTrash()
    } else if (step === 1) {
      step = 2
      vi.advanceTimersByTime(50)
      focus(lineOf('3'))
      immediate = press('Enter')
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(immediate).toBe(false)
})
