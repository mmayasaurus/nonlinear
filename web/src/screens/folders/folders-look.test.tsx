import { renderHooks, resetHooks, runEffects, runLayouts } from '../../../scripts/hooks.tsx'
import { afterEach, expect, test } from 'vitest'
import { Folders, type FoldersProps } from './folders.tsx'
import type { Folder, FolderEntry } from './made-of.ts'
import type { Seen } from './tree.tsx'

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
  renderHooks(() => Folders(props))
  runLayouts()
  runEffects()
}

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
