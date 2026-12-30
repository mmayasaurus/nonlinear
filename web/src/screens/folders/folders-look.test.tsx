import type { DependencyList, EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { Folders, type FoldersProps } from './folders.tsx'
import type { Folder, FolderEntry } from './made-of.ts'
import type { Seen } from './tree.tsx'

// Run React hooks and effects directly in Node so `Folders`'s lookup effect runs for real.
const states: unknown[] = []
const refs: { current: unknown }[] = []
const memos: { value: unknown; deps: DependencyList | undefined }[] = []
const effects: { deps: DependencyList | undefined; cleanup: (() => void) | undefined }[] = []
const layoutEffects: { deps: DependencyList | undefined; cleanup: (() => void) | undefined }[] = []
const queuedEffects: (() => void)[] = []
const queuedLayouts: (() => void)[] = []
const effectEvents: { current: (...args: never[]) => unknown }[] = []
let indices = { state: 0, ref: 0, memo: 0, effect: 0, layout: 0, event: 0 }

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
        if (!Object.is(states[i], value)) states[i] = value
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
}

afterEach(() => {
  resetHooks()
})

const nothing = () => undefined
const asyncNothing = () => Promise.resolve()

const folder: Folder = { id: 1, name: 'Notes', path: '~/Notes', write: true, agents: 'no', agents_see_keys: false, project: null, away: null }

function renderFolders(open: string, entry: FolderEntry | null | undefined, seen: Seen, onLook: (path: string) => Promise<void>) {
  const props: FoldersProps = {
    folder,
    open,
    entry,
    isAtChanges: false,
    onOpen: nothing,
    seen,
    onLook,
    changes: [],
    docsHref: '#docs',
    settingsHref: '#settings',
    changesHref: '#changes',
    hrefOf: (p) => `#${encodeURI(p)}`,
    onNewNote: () => Promise.resolve('New.md'),
    onAddFolder: asyncNothing,
    onShowInFinder: asyncNothing,
    onOpenIn: asyncNothing,
    onPutFilesBack: asyncNothing,
    onLookAt: nothing,
    onLookAgain: asyncNothing,
    showFile: () => null,
    useNote: () => ({
      page: null,
      name: { value: '', isWritten: false, state: undefined, onChange: nothing, saveTyped: nothing, saveShown: nothing, reset: nothing },
      text: { value: '', isWritten: false, state: undefined, onChange: nothing, saveTyped: nothing, saveShown: nothing, reset: nothing },
      isSaving: false,
      about: undefined,
      writing: { drafts: {}, write: nothing, putAway: nothing, throwAway: nothing },
    }),
    useText: () => ({
      text: null,
      writing: { value: '', isWritten: false, state: undefined, onChange: nothing, saveTyped: nothing, saveShown: nothing, reset: nothing },
      isSaving: false,
    }),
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
  indices = { state: 0, ref: 0, memo: 0, effect: 0, layout: 0, event: 0 }
  function Host() {
    Folders(props)
    return null
  }
  renderToStaticMarkup(<Host />)
  for (const run of queuedLayouts.splice(0)) run()
  for (const run of queuedEffects.splice(0)) run()
}

test('opening an uncached folder whose name contains a newline requests that exact path', async () => {
  const looked: string[] = []
  const entry: FolderEntry = { path: 'Work\nOld', name: 'Work\nOld', kind: 'folder', at: 0, count: 1 }
  renderFolders('Work\nOld', entry, { '': [entry] }, (path) => {
    looked.push(path)
    return Promise.resolve()
  })
  await Promise.resolve()
  expect(looked).toEqual(['Work\nOld'])
})

test('opening a nested file inside folders with newlines requests each ancestor path intact', async () => {
  const looked: string[] = []
  const file: FolderEntry = { path: 'Work\nOld/Sub\nDir/Note.md', name: 'Note', kind: 'note', at: 0, count: null }
  renderFolders(file.path, file, {}, (path) => {
    looked.push(path)
    return Promise.resolve()
  })
  await Promise.resolve()
  expect(looked).toEqual(['', 'Work\nOld', 'Work\nOld/Sub\nDir'])
})

test('opening an already cached folder with a newline requests nothing', async () => {
  const looked: string[] = []
  const entry: FolderEntry = { path: 'Work\nOld', name: 'Work\nOld', kind: 'folder', at: 0, count: 0 }
  renderFolders('Work\nOld', entry, { '': [entry], 'Work\nOld': [] }, (path) => {
    looked.push(path)
    return Promise.resolve()
  })
  await Promise.resolve()
  expect(looked).toEqual([])
})
