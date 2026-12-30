import type { DependencyList, EffectCallback, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import type { OpenPage, PageLine, PageView } from './made-of.ts'
import { Pages, type PagesProps } from './pages.tsx'

// Run React hooks and effects directly in Node so `Pages` state transitions can be tested without a browser.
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
    if (slot) slot.current = act
    else effectEvents[i] = { current: act }
    return (...args: never[]) => effectEvents[i]?.current(...args)
  },
}))

const takeRedraw = () => {
  const dirty = needsRedraw
  needsRedraw = false
  return dirty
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
}

afterEach(() => {
  resetHooks()
})

const nothing = () => undefined
const asyncNothing = () => Promise.resolve()

const pageLine = (id: number, name: string): PageLine => ({
  id, name, parent: null, project: 1, owner: 'owner', checked: 'no', writer: 'owner', at: 0, private: false, only_owner_writes: false,
})

const pageView = (line: PageLine): PageView => ({
  ...line, text: '', changed: null, here: [], checked_at: null, beside: [], left_out: null, needs_work: null,
})

const usePage = (id: number): OpenPage => ({
  page: pageView(pageLine(id, `Page ${String(id)}`)),
  name: { value: `Page ${String(id)}`, isWritten: false, state: undefined, onChange: nothing, saveTyped: nothing, saveShown: nothing, reset: nothing },
  text: { value: '', isWritten: false, state: undefined, onChange: nothing, saveTyped: nothing, saveShown: nothing, reset: nothing },
  isSaving: false,
  about: undefined,
  writing: { drafts: {}, write: nothing, putAway: nothing, throwAway: nothing },
})

interface ElementLike {
  type: unknown
  props: Record<string, unknown>
}

function findAll(node: unknown, match: (el: ElementLike) => boolean, out: ElementLike[] = []): ElementLike[] {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, match, out)
    return out
  }
  const el = node as ReactElement<Record<string, unknown>>
  if (match(el)) out.push(el)
  return findAll(el.props['children'], match, out)
}

function makeHarness(initial: { open: number | null; onNew?: (name: string) => Promise<number> }) {
  let pages: PageLine[] = [pageLine(1, 'First'), pageLine(4, 'Fourth')]
  let open: number | null = initial.open
  let isVersionsOpen = false
  let tree: unknown

  const props = (): PagesProps => ({
    pages,
    open,
    onOpen: (id) => { open = id },
    usePage,
    isAboutOpen: false,
    onAbout: nothing,
    onNew: initial.onNew ?? ((name) => {
      const id = 13
      pages = [...pages, pageLine(id, name)]
      return Promise.resolve(id)
    }),
    isVersionsOpen,
    onVersions: (isOn) => { isVersionsOpen = isOn },
    usePageVersions: () => ({ versions: undefined, compare: undefined }),
    hrefOf: ({ id }) => `#page-${String(id)}`,
    crew: [],
    ownerName: 'Owner',
    faceOf: () => null,
    onTakeBack: () => Promise.resolve({ stayed: 0 }),
    onPutPiecesBack: asyncNothing,
    onLeaveOut: asyncNothing,
    onSettle: asyncNothing,
    onCheck: asyncNothing,
    onKeepWords: asyncNothing,
    onIssue: () => Promise.resolve(true),
    onOwner: asyncNothing,
    onOnlyOwnerWrites: asyncNothing,
    onShowToAgents: asyncNothing,
    onPutBack: asyncNothing,
    onTrash: asyncNothing,
  })

  const draw = () => {
    let current: unknown
    do {
      needsRedraw = false
      isDrawing = true
      indices = { state: 0, ref: 0, memo: 0, effect: 0, layout: 0, event: 0 }
      function Host() {
        current = Pages(props())
        return null
      }
      renderToStaticMarkup(<Host />)
      isDrawing = false
    } while (takeRedraw())
    // Run layout effects with a minimal document stub so `now.current` stays updated.
    const prevDoc = globalThis.document
    Object.defineProperty(globalThis, 'document', { value: { activeElement: null, body: {} }, configurable: true })
    try {
      for (const run of queuedLayouts.splice(0)) run()
    } finally {
      Object.defineProperty(globalThis, 'document', { value: prevDoc, configurable: true })
    }
    for (const run of queuedEffects.splice(0)) run()
    tree = current
    return tree
  }

  const panes = () => {
    const list = findAll(tree, (el) => el.props['className'] === 'docs-list')[0]
    const pane = findAll(tree, (el) => el.props['className'] === 'docs-open')[0]
    const opened = findAll(tree, (el) => typeof el.props['onList'] === 'function')[0]
    const pageTree = findAll(tree, (el) => Array.isArray(el.props['tree']) && typeof el.props['onOpen'] === 'function')[0]
    const newButton = findAll(tree, (el) => el.props['children'] === 'New page' && typeof el.props['onPress'] === 'function')[0]
    return {
      listBehind: list?.props['data-behind'],
      openBehind: pane?.props['data-behind'],
      openedId: opened?.props['id'],
      isNew: opened?.props['isNew'],
      goList: opened?.props['onList'] as (() => void) | undefined,
      openFromTree: pageTree?.props['onOpen'] as ((id: number) => void) | undefined,
      pressNew: newButton?.props['onPress'] as (() => void) | undefined,
    }
  }

  return {
    draw,
    panes,
    get open() { return open },
    set open(value: number | null) { open = value },
    set versions(value: boolean) { isVersionsOpen = value },
  }
}

test('creating a new page while in list-only mode leaves the list and shows the new page', async () => {
  const h = makeHarness({ open: 4 })
  h.draw()
  expect(h.panes().openBehind).toBeUndefined()
  expect(h.panes().listBehind).toBe(true)

  // Press "Show the list of pages".
  h.panes().goList?.()
  h.draw()
  expect(h.panes().openBehind).toBe(true)
  expect(h.panes().listBehind).toBeUndefined()

  // Press "New page".
  h.panes().pressNew?.()
  await Promise.resolve()
  await Promise.resolve()
  h.draw()
  expect(h.open).toBe(13)
  expect(h.panes().openBehind).toBeUndefined()
  expect(h.panes().listBehind).toBe(true)
  expect(h.panes().openedId).toBe(13)
  expect(h.panes().isNew).toBe(true)
})

test('opening another page from outside (address, search, link, Undo) while in list-only mode leaves the list', () => {
  const h = makeHarness({ open: 4 })
  h.draw()
  h.panes().goList?.()
  h.draw()
  expect(h.panes().openBehind).toBe(true)

  // External navigation changes `open` from 4 to 1.
  h.open = 1
  h.draw()
  expect(h.panes().openBehind).toBeUndefined()
  expect(h.panes().listBehind).toBe(true)
  expect(h.panes().openedId).toBe(1)
})

test('going to no page in the address and then opening the previously shown page leaves the list', () => {
  const h = makeHarness({ open: 4 })
  h.draw()
  h.panes().goList?.()
  h.draw()
  expect(h.panes().openBehind).toBe(true)

  h.open = null
  h.draw()
  expect(h.panes().openBehind).toBe(true)

  h.open = 4
  h.draw()
  expect(h.panes().openBehind).toBeUndefined()
  expect(h.panes().listBehind).toBe(true)
  expect(h.panes().openedId).toBe(4)
})

test('opening versions and closing them does not leave the page hidden behind the list', () => {
  const h = makeHarness({ open: 4 })
  h.draw()
  h.panes().goList?.()
  h.draw()
  expect(h.panes().openBehind).toBe(true)

  h.versions = true
  h.draw()
  h.versions = false
  h.draw()
  expect(h.panes().openBehind).toBeUndefined()
  expect(h.panes().listBehind).toBe(true)
})

test('opening the previously marked page from the list while New page is in flight stays on that page', async () => {
  let finishNew!: (id: number) => void
  const h = makeHarness({
    open: 4,
    onNew: () => new Promise<number>((resolve) => { finishNew = resolve }),
  })
  h.draw()
  h.panes().goList?.()
  h.draw()
  h.panes().pressNew?.()
  await Promise.resolve()

  // User leaves list by opening page 4 again before onNew resolves.
  h.panes().openFromTree?.(4)
  h.draw()
  expect(h.panes().openBehind).toBeUndefined()

  finishNew(13)
  await Promise.resolve()
  await Promise.resolve()
  h.draw()
  expect(h.open).toBe(4)
  expect(h.panes().openBehind).toBeUndefined()
})
