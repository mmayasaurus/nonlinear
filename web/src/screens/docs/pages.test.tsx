import { renderHooks, resetHooks, runEffects, runLayouts } from '../../../scripts/hooks.tsx'
import type { ReactElement } from 'react'
import { afterEach, expect, test } from 'vitest'
import type { OpenPage, PageLine, PageView } from './made-of.ts'
import { NewPageButtons } from './home.tsx'
import { Pages, type PagesProps } from './pages.tsx'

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

function makeHarness(initial: { open: number | null; onNew?: PagesProps['onNew'] }) {
  const pages: PageLine[] = [pageLine(1, 'First'), pageLine(4, 'Fourth')]
  let open: number | null = initial.open
  let isVersionsOpen = false
  let tree: unknown

  const props = (): PagesProps => ({
    pages,
    open,
    onOpen: (id) => { open = id },
    usePage,
    homeName: 'Wiki home',
    isHome: false,
    onHome: nothing,
    home: null,
    files: [],
    onFile: nothing,
    folded: [],
    onFold: nothing,
    isAboutOpen: false,
    onAbout: nothing,
    onNew: initial.onNew ?? (() => Promise.resolve(13)),
    canChoose: true,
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
    onAccess: asyncNothing,
    onPutBack: asyncNothing,
    onTrash: asyncNothing,
  })

  const draw = () => {
    const current = renderHooks(() => Pages(props()))
    // Run layout effects with a minimal document stub so `now.current` stays updated.
    const prevDoc = globalThis.document
    Object.defineProperty(globalThis, 'document', { value: { activeElement: null, body: {} }, configurable: true })
    try {
      runLayouts()
    } finally {
      Object.defineProperty(globalThis, 'document', { value: prevDoc, configurable: true })
    }
    runEffects()
    tree = current
    return tree
  }

  const panes = () => {
    const list = findAll(tree, (el) => el.props['className'] === 'docs-list')[0]
    const pane = findAll(tree, (el) => el.props['className'] === 'docs-open')[0]
    const opened = findAll(tree, (el) => typeof el.props['onList'] === 'function')[0]
    const pageTree = findAll(tree, (el) => Array.isArray(el.props['tree']) && typeof el.props['onOpen'] === 'function')[0]
    const buttons = findAll(tree, (el) => el.type === NewPageButtons)[0]
    return {
      listBehind: list?.props['data-behind'],
      openBehind: pane?.props['data-behind'],
      goList: opened?.props['onList'] as (() => void) | undefined,
      openFromTree: pageTree?.props['onOpen'] as ((id: number) => void) | undefined,
      pressNew: buttons?.props['onMake'] as (() => void) | undefined,
      pressPrivate: buttons?.props['onPrivate'] as (() => void) | undefined,
      privateInside: opened?.props['onPrivateInside'] as (() => void) | undefined,
    }
  }

  return {
    draw,
    panes,
    get open() { return open },
    set versions(value: boolean) { isVersionsOpen = value },
  }
}

test.each([null, 4])('a private page is private in the creation request itself (parent %s)', async (parent) => {
  const sent: Parameters<PagesProps['onNew']>[1][] = []
  const h = makeHarness({ open: 4, onNew: (_, choices) => {
    sent.push(choices)
    return Promise.resolve(13)
  } })
  h.draw()
  if (parent === null) h.panes().pressPrivate?.()
  else h.panes().privateInside?.()
  await Promise.resolve()
  expect(sent).toEqual([{ parent, private: true }])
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
