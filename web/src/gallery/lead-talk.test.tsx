import { isValidElement, useState, type DependencyList, type EffectCallback, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import type { TalkProps } from '../screens/plan/talk.tsx'
import type { Others } from './lead.tsx'

interface Slot {
  deps: DependencyList | undefined
  stop: (() => void) | undefined
}
interface Pending {
  index: number
  start: EffectCallback
  deps: DependencyList | undefined
}

const pendingLayout: Pending[] = []
const layoutSlots: Slot[] = []
let layoutCursor = 0

const pendingEffect: Pending[] = []
const effectSlots: Slot[] = []
let effectCursor = 0

function sameDeps(a: DependencyList | undefined, b: DependencyList | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false
  return a.every((one, i) => Object.is(one, b[i]))
}

vi.mock('react', async (original) => {
  const real = await original<typeof import('react')>()
  return {
    ...real,
    useLayoutEffect: (start: EffectCallback, deps?: DependencyList) => {
      const index = layoutCursor++
      const prev = layoutSlots[index]
      if (!prev || !sameDeps(prev.deps, deps)) pendingLayout.push({ index, start, deps })
    },
    useEffect: (start: EffectCallback, deps?: DependencyList) => {
      const index = effectCursor++
      const prev = effectSlots[index]
      if (!prev || !sameDeps(prev.deps, deps)) pendingEffect.push({ index, start, deps })
    },
    useEffectEvent: <T extends (...args: never[]) => unknown>(fn: T): T => {
      const box = real.useRef(fn)
      box.current = fn
      const stable = real.useRef(((...args: Parameters<T>) => box.current(...args)) as T)
      return stable.current
    },
  }
})

const observers = new Set<{ cb: (entries: { contentRect: { width: number } }[]) => void; target: unknown }>()
class FakeResizeObserver {
  private readonly cb: (entries: { contentRect: { width: number } }[]) => void
  private entry: { cb: (entries: { contentRect: { width: number } }[]) => void; target: unknown } | undefined
  constructor(cb: (entries: { contentRect: { width: number } }[]) => void) {
    this.cb = cb
  }
  observe(target: unknown) {
    this.entry = { cb: this.cb, target }
    observers.add(this.entry)
  }
  disconnect() {
    if (this.entry) observers.delete(this.entry)
    this.entry = undefined
  }
}

function flush(pending: Pending[], slots: Slot[]) {
  for (const { index, start, deps } of pending.splice(0)) {
    slots[index]?.stop?.()
    const stop = start()
    slots[index] = { deps, stop: typeof stop === 'function' ? stop : undefined }
  }
}

function flushAll() {
  flush(pendingLayout, layoutSlots)
  flush(pendingEffect, effectSlots)
}

function findOne<P>(node: ReactNode, match: (el: ReactElement<P>) => boolean): ReactElement<P> | undefined {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) {
      const found = findOne(child, match)
      if (found) return found
    }
    return undefined
  }
  if (!isValidElement<P & { children?: ReactNode }>(node)) return undefined
  if (match(node as ReactElement<P>)) return node as ReactElement<P>
  return findOne(node.props.children, match)
}

interface FakeEl {
  name: string
  visible: boolean
  isConnected: boolean
  focused: number
  getClientRects: () => object[]
  focus: () => void
  listeners: Map<string, (event: { target: unknown }) => void>
  addEventListener: (name: string, fn: (event: { target: unknown }) => void) => void
  removeEventListener: (name: string) => void
  setSelectionRange?: () => void
  value?: string
}

class FakeNode implements FakeEl {
  name: string
  visible: boolean
  isConnected = true
  focused = 0
  listeners = new Map<string, (event: { target: unknown }) => void>()
  private readonly doc: { activeElement: FakeEl | null } | undefined
  constructor(name: string, visible = true, doc?: { activeElement: FakeEl | null }) {
    this.name = name
    this.visible = visible
    this.doc = doc
  }
  getClientRects() { return this.visible ? [{}] : [] }
  focus() {
    if (!this.visible) return
    this.focused += 1
    if (this.doc) this.doc.activeElement = this
  }
  addEventListener(name: string, fn: (event: { target: unknown }) => void) { this.listeners.set(name, fn) }
  removeEventListener(name: string) { this.listeners.delete(name) }
}

function makeEl(name: string, visible = true, doc?: { activeElement: FakeEl | null }): FakeEl {
  return new FakeNode(name, visible, doc)
}

function reset() {
  pendingLayout.length = 0
  pendingEffect.length = 0
  for (const slot of layoutSlots.splice(0)) slot.stop?.()
  for (const slot of effectSlots.splice(0)) slot.stop?.()
  layoutCursor = 0
  effectCursor = 0
  observers.clear()
}

/** In milliseconds. Each of these loads all of the gallery's pages anew, and that takes seconds on a
    busy computer. */
const LOADS = 60_000

afterEach(() => {
  reset()
  vi.unstubAllGlobals()
  vi.resetModules()
})

async function setupLead(search: string, elements: { talkBtn?: FakeEl; heading?: FakeEl; main: FakeEl; textarea: FakeEl; body: FakeEl }) {
  vi.resetModules()
  const nothing = () => undefined
  const doc = {
    body: elements.body,
    activeElement: elements.body as FakeEl | null,
    documentElement: { dataset: {} as Record<string, string> },
    addEventListener: nothing,
    removeEventListener: nothing,
    querySelector: (selector: string): FakeEl | null => {
      if (selector === '.lead-top-talk button') return elements.talkBtn ?? null
      if (selector === '.lead-top h2') return elements.heading ?? null
      if (selector === 'main') return elements.main
      if (selector === '.lead-talk .chat-write textarea') return elements.textarea
      if (selector === '.lead-plan') return makeEl('lead-plan')
      return null
    },
    querySelectorAll: (selector: string): FakeEl[] => {
      if (selector === '.lead-top-talk button') return elements.talkBtn ? [elements.talkBtn] : []
      if (selector === '.lead-top h2') return elements.heading ? [elements.heading] : []
      return []
    },
  }
  const win = {
    location: { search },
    matchMedia: () => ({ matches: false, addEventListener: nothing, removeEventListener: nothing }),
    addEventListener: nothing,
    removeEventListener: nothing,
    requestAnimationFrame: (cb: () => void) => { cb(); return 1 },
    cancelAnimationFrame: nothing,
    HTMLElement: class { readonly nodeType = 1 },
    screen: {},
  } as Record<string, unknown>
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', win)
  vi.stubGlobal('Element', FakeNode)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.stubGlobal('requestAnimationFrame', win['requestAnimationFrame'])
  vi.stubGlobal('cancelAnimationFrame', nothing)
  const mod = await import('./lead.tsx')
  const { PlanFrame } = await import('../screens/plan/frame.tsx')
  const { Talk } = await import('../screens/plan/talk.tsx')
  return { mod, doc, win, PlanFrame, Talk }
}

test('widening a narrow plan window resets talk to plan mode, keeps textarea focus, and rescues focus when Close unmounts', { timeout: LOADS }, async () => {
  const body = makeEl('body', true)
  const docRef = { activeElement: body as FakeEl | null }
  const talkBtn = makeEl('talk-btn', true, docRef)
  const heading = makeEl('heading', true, docRef)
  const main = makeEl('main', true, docRef)
  const textarea = Object.assign(makeEl('textarea', true, docRef), { value: '', setSelectionRange: () => undefined })
  const { mod, doc, PlanFrame, Talk } = await setupLead('?only=lead&show=plan&tabs=1', { talkBtn, heading, main, textarea, body })
  docRef.activeElement = doc.activeElement
  Object.defineProperty(doc, 'activeElement', { get: () => docRef.activeElement, set: (v: FakeEl | null) => { docRef.activeElement = v } })

  // Unwrap PlanPage from LeadScreens so we can drive its hooks across renders.
  let pageEl: ReactElement | undefined
  function Grab() {
    const shell = mod.LeadScreens()
    const mainEl = findOne<{ children?: ReactElement }>(shell, (el) => el.type === 'main')
    pageEl = mainEl?.props.children
    return null
  }
  renderToStaticMarkup(<Grab />)
  if (!pageEl || typeof pageEl.type !== 'function') throw new Error('missing PlanPage')
  const PlanPage = pageEl.type as (props: Record<string, unknown>) => ReactNode
  const pageProps = pageEl.props as Record<string, unknown>
  reset()

  const frameNode = makeEl('lead-plan')
  let finished = false
  function Harness() {
    layoutCursor = 0
    effectCursor = 0
    const [step, setStep] = useState(0)
    const tree = PlanPage(pageProps)
    const frameEl = findOne<{ isTalkOpen?: boolean; talk?: ReactElement<TalkProps>; children?: ReactNode; onWide?: () => void }>(
      tree,
      (el) => el.type === PlanFrame,
    )
    const talkEl = frameEl?.props.talk
    const place = talkEl?.props.place
    const waitsEl = findOne<{ onTalk?: () => void }>(frameEl?.props.children, (el) => typeof el.props.onTalk === 'function')
    // Also mount PlanFrame so its ResizeObserver attaches.
    const frameTree = frameEl ? PlanFrame(frameEl.props as Parameters<typeof PlanFrame>[0]) : null
    const frameDiv = findOne<{ ref?: { current: unknown } }>(frameTree, (el) => el.type === 'div')
    if (frameDiv?.props.ref) frameDiv.props.ref.current = frameNode

    flushAll()

    if (step === 0) {
      expect(frameEl?.props.isTalkOpen).toBe(false)
      expect(place?.is).toBe('plan')
      // In narrow window, open Talk about it.
      waitsEl?.props.onTalk?.()
      setStep(1)
    } else if (step === 1) {
      expect(frameEl?.props.isTalkOpen).toBe(true)
      expect(place?.is).toBe('beside')
      // Focus is now in the textarea. Widen to >= 860px.
      doc.activeElement = textarea
      frameNode.listeners.get('focusin')?.({ target: textarea })
      talkBtn.visible = false // Hidden at >= 860px.
      expect(observers.size).toBeGreaterThan(0)
      for (const one of [...observers]) one.cb([{ contentRect: { width: 920 } }])
      setStep(2)
    } else if (step === 2) {
      // Widening must switch back to plan mode and keep focus in the textarea (not steal it).
      expect(frameEl?.props.isTalkOpen).toBe(false)
      expect(place?.is).toBe('plan')
      expect(doc.activeElement).toBe(textarea)
      expect(heading.focused).toBe(0)
      // Shrinking back while focus was in the chat rescues focus to the now-visible Talk about it button.
      talkBtn.visible = true
      textarea.visible = false
      doc.activeElement = body
      for (const one of [...observers]) one.cb([{ contentRect: { width: 700 } }])
      expect(doc.activeElement).toBe(talkBtn)
      // Growing again hides that button, and the title of the page has the focus.
      frameNode.listeners.get('focusin')?.({ target: talkBtn })
      talkBtn.visible = false
      textarea.visible = true
      doc.activeElement = body
      for (const one of [...observers]) one.cb([{ contentRect: { width: 920 } }])
      expect(doc.activeElement).toBe(heading)
      talkBtn.visible = true
      // Open talk again, pretend focus was on Close the panel (drops to body on widen).
      waitsEl?.props.onTalk?.()
      setStep(3)
    } else if (step === 3) {
      expect(frameEl?.props.isTalkOpen).toBe(true)
      doc.activeElement = body
      talkBtn.visible = false
      for (const one of [...observers]) one.cb([{ contentRect: { width: 920 } }])
      setStep(4)
    } else if (step === 4) {
      expect(frameEl?.props.isTalkOpen).toBe(false)
      expect(place?.is).toBe('plan')
      // Focus must NOT end up on document.body when Close the panel unmounts on widen.
      expect(doc.activeElement).not.toBe(body)
      expect(doc.activeElement).toBe(textarea)
      finished = true
    }
    expect(Talk).toBeDefined()
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(finished).toBe(true)
})

test('closing narrow plan chat skips a hidden Talk about it button and falls back to heading or main when Empty', { timeout: LOADS }, async () => {
  const body = makeEl('body', true)
  const docRef = { activeElement: body as FakeEl | null }
  const talkBtn = makeEl('talk-btn', false, docRef) // hidden (display: none)
  const heading = makeEl('heading', true, docRef)
  const main = makeEl('main', true, docRef)
  const textarea = Object.assign(makeEl('textarea', true, docRef), { value: '', setSelectionRange: () => undefined })
  const { mod, doc, win, PlanFrame } = await setupLead('?only=lead&show=notes', { talkBtn, heading, main, textarea, body })
  Object.defineProperty(doc, 'activeElement', { get: () => docRef.activeElement, set: (v: FakeEl | null) => { docRef.activeElement = v } })

  let pageEl: ReactElement | undefined
  function Grab() {
    const shell = mod.LeadScreens()
    const mainEl = findOne<{ children?: ReactElement }>(shell, (el) => el.type === 'main')
    pageEl = mainEl?.props.children
    return null
  }
  renderToStaticMarkup(<Grab />)
  if (!pageEl || typeof pageEl.type !== 'function') throw new Error('missing NotesPage')
  const NotesPage = pageEl.type as (props: Record<string, unknown>) => ReactNode
  const pageProps = pageEl.props as Record<string, unknown>
  reset()

  let finished = false
  function Harness() {
    layoutCursor = 0
    effectCursor = 0
    const [step, setStep] = useState(0)
    const tree = NotesPage(pageProps)
    const frameEl = findOne<{ isTalkOpen?: boolean; talk?: ReactElement<TalkProps>; children?: ReactNode }>(
      tree,
      (el) => el.type === PlanFrame,
    )
    const place = frameEl?.props.talk?.props.place
    const notesEl = findOne<{ onTalk?: () => void }>(frameEl?.props.children, (el) => typeof el.props.onTalk === 'function')
    flushAll()

    if (step === 0) {
      notesEl?.props.onTalk?.()
      setStep(1)
    } else if (step === 1) {
      expect(place?.is).toBe('beside')
      // returnTo must skip the hidden Talk about it button and return the visible heading.
      if (place?.is === 'beside') {
        expect(place.returnTo()).toBe(heading)
        // Pressing Close when Talk about it is hidden must focus the heading, not body.
        doc.activeElement = body
        place.onClose()
      }
      setStep(2)
    } else if (step === 2) {
      expect(doc.activeElement).toBe(heading)
      // Open again, then clear Notes to Empty (neither talkBtn nor heading exists), then close.
      notesEl?.props.onTalk?.()
      setStep(3)
    } else if (step === 3) {
      const lead = win['lead'] as Partial<Others> | undefined
      lead?.notes?.(() => null)
      talkBtn.visible = false
      heading.visible = false
      setStep(4)
    } else if (step === 4) {
      expect(place?.is).toBe('beside')
      if (place?.is === 'beside') {
        expect(place.returnTo()).toBe(main)
        doc.activeElement = body
        place.onClose()
      }
      setStep(5)
    } else if (step === 5) {
      expect(doc.activeElement).toBe(main)
      expect(doc.activeElement).not.toBe(body)
      finished = true
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(finished).toBe(true)
})
