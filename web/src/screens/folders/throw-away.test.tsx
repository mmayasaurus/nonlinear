import type { DependencyList, EffectCallback, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import type { Drafting } from '../../parts/drafts.ts'
import type { ToastWords } from '../../parts/toast.tsx'
import type { PageView } from '../docs/made-of.ts'
import type { Writing } from '../panes/store.ts'
import { Folders, type FoldersProps } from './folders.tsx'
import type { CellChange, Folder, FolderEntry, OpenNote } from './made-of.ts'
import { placed, rowAt, unsaved, type Rows } from './rows.ts'
import { TableFile } from './table-file.tsx'
import { TextFile } from './text-file.tsx'

let closeLastToast: (() => void) | undefined
vi.mock('../../parts/toast.tsx', async (original) => {
  const real = await original<typeof import('../../parts/toast.tsx')>()
  return {
    ...real,
    toast: (words: ToastWords) => {
      const close = real.toast(words)
      closeLastToast = close
      return close
    },
  }
})
const { undoNewest } = await import('../../parts/toast.tsx')

// Run React hooks and effects directly in Node so `useThrowAway` and `toast` run for real.
const states: unknown[] = []
const refs: { current: unknown }[] = []
const memos: { value: unknown; deps: DependencyList | undefined }[] = []
const effects: { deps: DependencyList | undefined; cleanup: (() => void) | undefined }[] = []
const layoutEffects: { deps: DependencyList | undefined; cleanup: (() => void) | undefined }[] = []
const queuedEffects: (() => void)[] = []
const queuedLayouts: (() => void)[] = []
const effectEvents: { current: (...args: never[]) => unknown }[] = []
let indices = { state: 0, ref: 0, memo: 0, effect: 0, layout: 0, event: 0 }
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
          rerender?.()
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

function runRender<T>(make: () => T): T {
  let out!: T
  indices = { state: 0, ref: 0, memo: 0, effect: 0, layout: 0, event: 0 }
  function Host() {
    out = make()
    return null
  }
  renderToStaticMarkup(<Host />)
  for (const run of queuedLayouts.splice(0)) run()
  for (const run of queuedEffects.splice(0)) run()
  return out
}

afterEach(() => {
  resetHooks()
  closeLastToast?.()
  closeLastToast = undefined
  vi.useRealTimers()
})

const nothing = () => undefined
const asyncNothing = () => Promise.resolve()

type GoneWriting = Pick<Drafting, 'drafts' | 'write' | 'throwAway'> & { drop: (name: string) => void }

function findWriting(node: unknown): GoneWriting | undefined {
  if (!node || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findWriting(child)
      if (found) return found
    }
    return undefined
  }
  const el = node as ReactElement<{ children?: unknown; writing?: unknown; drop?: unknown; throwAway?: unknown }>
  if (el.props.writing && typeof el.props.writing === 'object' && 'drop' in el.props.writing) {
    return el.props.writing as GoneWriting
  }
  if (typeof el.props.drop === 'function' && typeof el.props.throwAway === 'function') {
    return el.props as unknown as GoneWriting
  }
  return findWriting(el.props.children)
}

test('TableFile: throwing away drafts twice before Undo that restores both batches and keeps same-cell conflicts copyable', () => {
  const initial: Rows = [['Internet', '45'], ['Phone', '20'], ['Coffee', '14']]
  const first: CellChange = { id: 1, row: rowAt(initial, 1), column: 1, to: '99' }
  const secondSameCell: CellChange = { id: 1, row: rowAt(initial, 1), column: 1, to: '55' }
  const secondOtherCell: CellChange = { id: 2, row: rowAt(initial, 2), column: 1, to: '28' }
  let table: { heading: readonly string[]; rows: Rows } | null = null
  let changes: readonly CellChange[] = [first]
  let writing: GoneWriting | undefined

  const draw = () => {
    const tree = runRender(() =>
      TableFile({
        name: 'costs.csv',
        open: {
          table,
          changes,
          onChanges: (next) => { changes = next },
          onSave: nothing,
          isSaving: false,
          problem: undefined,
        },
        onOpenIn: nothing,
      }),
    )
    writing = findWriting(tree)
  }
  draw()

  // First disappear + throw away.
  writing?.drop('cells')
  expect(changes).toEqual([])
  draw()

  // Table reappears, receives new edits (one in the same cell and one in another), disappears again, and is thrown away.
  table = { heading: ['What', 'How much'], rows: initial }
  changes = [secondSameCell, secondOtherCell]
  draw()
  table = null
  draw()
  writing?.drop('cells')
  expect(changes).toEqual([])
  draw()

  // Undo while the table is still gone: all three edits are shown in Gone's YouWereWriting (none overwritten by map key collision).
  expect(undoNewest()).toBe(true)
  draw()
  expect(writing?.drafts['cells']?.text).toContain('Phone, column 2: 55')
  expect(writing?.drafts['cells']?.text).toContain('Phone, column 2: 99')
  expect(writing?.drafts['cells']?.text).toContain('Coffee, column 2: 28')

  // When the table reappears, the newer edit is in Phone's cell, Coffee's edit is in its cell, and the older Phone edit waits above to be copied.
  table = { heading: ['What', 'How much'], rows: initial }
  draw()
  expect(unsaved(initial, changes)).toEqual(
    expect.arrayContaining([
      { row: 1, column: 1, to: '55' },
      { row: 2, column: 1, to: '28' },
    ]),
  )
  expect(placed(initial, changes).lost.map(({ to, onlyCopy }) => [to, onlyCopy])).toEqual([['99', true]])
  expect(new Set(changes.map(({ id }) => id)).size).toBe(3)
})

test('TableFile: once an earlier Undo toast expires without being pressed, a later Undo brings back only the new throw-away', () => {
  const initial: Rows = [['Internet', '45'], ['Phone', '20'], ['Coffee', '14']]
  const first: CellChange = { id: 1, row: rowAt(initial, 1), column: 1, to: '99' }
  const second: CellChange = { id: 1, row: rowAt(initial, 2), column: 1, to: '28' }
  let changes: readonly CellChange[] = [first]
  let writing: GoneWriting | undefined

  const draw = () => {
    const tree = runRender(() =>
      TableFile({
        name: 'costs.csv',
        open: { table: null, changes, onChanges: (next) => { changes = next }, onSave: nothing, isSaving: false, problem: undefined },
        onOpenIn: nothing,
      }),
    )
    writing = findWriting(tree)
  }
  draw()

  // First discard, then its toast expires (closes without pressing Undo).
  writing?.drop('cells')
  expect(changes).toEqual([])
  closeLastToast?.()
  expect(undoNewest()).toBe(false)

  // Later discard under the same key starts a fresh Undo that does not resurrect the expired batch.
  changes = [second]
  draw()
  writing?.drop('cells')
  expect(changes).toEqual([])
  draw()
  expect(undoNewest()).toBe(true)
  expect(changes.map(({ to }) => to)).toEqual(['28'])
})

test('TableFile: throwing away two lost cells with the same reused id before Undo that restores both', () => {
  const initial: Rows = [['Internet', '45'], ['Phone', '20'], ['Coffee', '14']]
  const withoutPhone: Rows = [['Internet', '45'], ['Coffee', '14']]
  const withoutCoffee: Rows = [['Internet', '45'], ['Phone', '20']]
  const phoneEdit: CellChange = { id: 1, row: rowAt(initial, 1), column: 1, to: '99' }
  const coffeeEdit: CellChange = { id: 1, row: rowAt(initial, 2), column: 1, to: '28' }
  let rows: Rows = withoutPhone
  let changes: readonly CellChange[] = [phoneEdit]
  let writing: GoneWriting | undefined

  const draw = () => {
    const tree = runRender(() =>
      TableFile({
        name: 'costs.csv',
        open: {
          table: { heading: ['What', 'How much'], rows },
          changes,
          onChanges: (next) => { changes = next },
          onSave: nothing,
          isSaving: false,
          problem: undefined,
        },
        onOpenIn: nothing,
      }),
    )
    writing = findWriting(tree)
  }
  draw()

  writing?.drop('1')
  expect(changes).toEqual([])
  rows = withoutCoffee
  changes = [coffeeEdit]
  draw()
  writing?.drop('1')
  expect(changes).toEqual([])
  rows = initial
  draw()

  expect(undoNewest()).toBe(true)
  expect(unsaved(initial, changes)).toEqual(
    expect.arrayContaining([
      { row: 1, column: 1, to: '99' },
      { row: 2, column: 1, to: '28' },
    ]),
  )
  expect(new Set(changes.map(({ id }) => id)).size).toBe(2)
})

test('TableFile: throwing away two lost edits to the same cell under different ids keeps the newer one in the cell after Undo', () => {
  const initial: Rows = [['Internet', '45'], ['Phone', '20']]
  const withoutPhone: Rows = [['Internet', '45']]
  const older: CellChange = { id: 1, row: rowAt(initial, 1), column: 1, to: '99' }
  const newer: CellChange = { id: 2, row: rowAt(initial, 1), column: 1, to: '55' }
  let rows: Rows = withoutPhone
  let changes: readonly CellChange[] = [older]
  let writing: GoneWriting | undefined

  const draw = () => {
    const tree = runRender(() =>
      TableFile({
        name: 'costs.csv',
        open: {
          table: { heading: ['What', 'How much'], rows },
          changes,
          onChanges: (next) => { changes = next },
          onSave: nothing,
          isSaving: false,
          problem: undefined,
        },
        onOpenIn: nothing,
      }),
    )
    writing = findWriting(tree)
  }
  draw()

  // Discard older lost edit under id '1'.
  writing?.drop('1')
  expect(changes).toEqual([])
  draw()

  // Row returns, receives a newer edit under id '2', then disappears again and is discarded before Undo.
  rows = initial
  changes = [newer]
  draw()
  rows = withoutPhone
  draw()
  writing?.drop('2')
  expect(changes).toEqual([])
  draw()

  // Undo while row is still absent, then row returns: newer edit ('55') must win and older ('99') must be copy-only.
  expect(undoNewest()).toBe(true)
  rows = initial
  draw()
  expect(unsaved(initial, changes)).toEqual([{ row: 1, column: 1, to: '55' }])
  expect(placed(initial, changes).lost.map(({ to, onlyCopy }) => [to, onlyCopy])).toEqual([['99', true]])
})

test('TextFile: throwing away twice before Undo that restores both texts in order', () => {
  let fileText: string | null = null
  let draft: string | undefined = 'First words'
  let writing: GoneWriting | undefined

  const field = (): Writing => ({
    value: draft ?? fileText ?? '',
    isWritten: draft !== undefined,
    state: undefined,
    onChange: (next) => { draft = next },
    saveTyped: nothing,
    saveShown: nothing,
    reset: () => { draft = undefined },
  })
  const draw = () => {
    const tree = runRender(() =>
      TextFile({
        name: 'count-words.js',
        open: { text: fileText, writing: field(), isSaving: false },
        onOpenIn: nothing,
      }),
    )
    writing = findWriting(tree)
  }
  draw()

  // First throw-away while gone.
  writing?.drop('text')
  expect(draft).toBeUndefined()
  draw()

  // File comes back, user writes new words, file goes again, second throw-away before Undo.
  fileText = '// original'
  draft = 'Second words'
  draw()
  fileText = null
  draw()
  writing?.drop('text')
  expect(draft).toBeUndefined()
  draw()

  // Undo that restores both texts, older first.
  expect(undoNewest()).toBe(true)
  expect(draft).toBe('First words\n\nSecond words')
})

test('OpenedNote: throwing away text or name twice before Undo that restores both without losing either', () => {
  const folder: Folder = { id: 1, name: 'Notes', path: '~/Notes', write: true, agents: 'no', agents_see_keys: false, project: null, away: null }
  const entry: FolderEntry = { path: 'Work/Ideas.md', name: 'Ideas', kind: 'note', at: 0, count: null }
  const basePage: PageView = {
    id: 100, name: 'Ideas', parent: null, project: null, owner: 'owner', checked: 'no', writer: 'owner', at: 0, private: false, only_owner_writes: false,
    text: 'Start', changed: null, here: [], checked_at: null, beside: [], left_out: null, needs_work: null,
  }
  let isGone = true
  let textDraft: string | undefined = 'First body'
  let nameDraft: string | undefined = 'First name'
  let writing: GoneWriting | undefined

  const makeField = (read: () => string | undefined, write: (next: string | undefined) => void, fallback: string): Writing => ({
    value: read() ?? fallback,
    isWritten: read() !== undefined,
    state: undefined,
    onChange: (next) => { write(next) },
    saveTyped: nothing,
    saveShown: nothing,
    reset: () => { write(undefined) },
  })

  const useNote = (): OpenNote => ({
    page: isGone ? null : basePage,
    name: makeField(() => nameDraft, (next) => { nameDraft = next }, basePage.name),
    text: makeField(() => textDraft, (next) => { textDraft = next }, basePage.text),
    isSaving: false,
    about: undefined,
    writing: { drafts: {}, write: nothing, putAway: nothing, throwAway: nothing },
  })

  // Render OpenedNote directly by unwrapping Folders -> Opened -> OpenedNote once, then keeping OpenedNote's own hooks.
  const folderProps: FoldersProps = {
    folder,
    open: entry.path,
    entry,
    isAtChanges: false,
    onOpen: nothing,
    seen: { '': [], Work: [entry] },
    onLook: asyncNothing,
    changes: [],
    docsHref: '#docs',
    settingsHref: '#settings',
    changesHref: '#changes',
    hrefOf: (p) => `#${p}`,
    onNewNote: () => Promise.resolve('Work/New.md'),
    onAddFolder: asyncNothing,
    onShowInFinder: asyncNothing,
    onOpenIn: asyncNothing,
    onPutFilesBack: asyncNothing,
    onLookAt: nothing,
    onLookAgain: asyncNothing,
    showFile: () => null,
    useNote,
    useText: () => ({ text: null, writing: makeField(() => undefined, nothing, ''), isSaving: false }),
    useTable: () => ({ table: null, changes: [], onChanges: nothing, onSave: nothing, isSaving: false, problem: undefined }),
    useKeys: () => ({ text: null, onSave: asyncNothing }),
    useFound: () => [],
    usePageVersions: () => ({ versions: undefined, compare: undefined }),
    isAboutOpen: false,
    onAbout: nothing,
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
  }

  type FnEl = ReactElement<Record<string, unknown>, (props: Record<string, unknown>) => ReactElement>
  const findByProp = (node: unknown, prop: string): FnEl | undefined => {
    if (!node || typeof node !== 'object') return undefined
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = findByProp(child, prop)
        if (found) return found
      }
      return undefined
    }
    const el = node as ReactElement<{ children?: unknown } & Record<string, unknown>>
    if (typeof el.type === 'function' && prop in el.props) return el as unknown as FnEl
    return findByProp(el.props.children, prop)
  }

  const foldersTree = runRender(() => Folders(folderProps))
  const openedEl = findByProp(foldersTree, 'isLeft')
  if (!openedEl) throw new Error('Opened not found')
  const openedTree = runRender(() => openedEl.type(openedEl.props))
  const noteEl = findByProp(openedTree, 'useNote')
  if (!noteEl) throw new Error('OpenedNote not found')
  resetHooks()

  const draw = () => {
    const tree = runRender(() => noteEl.type(noteEl.props))
    writing = findWriting(tree)
  }
  draw()

  // First disappear + throw away both text and name.
  writing?.drop('text')
  writing?.drop('name')
  expect(textDraft).toBeUndefined()
  expect(nameDraft).toBeUndefined()
  draw()

  // Note reappears, receives new edits, disappears again, and is thrown away again before Undo.
  isGone = false
  textDraft = 'Second body'
  nameDraft = 'Second name'
  draw()
  isGone = true
  draw()
  writing?.drop('text')
  writing?.drop('name')
  expect(textDraft).toBeUndefined()
  expect(nameDraft).toBeUndefined()
  draw()

  // Undo that restores both bodies and both single-line names (joined with a space, not blank lines).
  expect(undoNewest()).toBe(true)
  expect(textDraft).toBe('First body\n\nSecond body')
  expect(nameDraft).toBe('First name Second name')
})
