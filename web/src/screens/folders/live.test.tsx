import { renderWithHooks, resetHooks, runEffects } from '../../../scripts/hooks.tsx'
import type { ReactNode } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { Refused } from '../../store/carrier.ts'
import type { DocsRead } from '../../wire/DocsRead.ts'
import { FileActions } from './file-actions.tsx'
import { DocsFolders } from './live.tsx'

type Read = { window: { read_docs_folder: { path: string; known: string | null } } }
const store = { standing: () => ({ is: 'here' }), call: vi.fn<(op: Read) => Promise<DocsRead>>() }
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => store,
  useDrafts: () => ({ drafts: {} }),
  useSend: () => ({}),
  useStanding: () => store.standing(),
  useBasics: () => ({ projects: [] }),
  useNotNow: () => undefined,
  useWhichData: () => 1,
  useAnswer: () => ({ answer: [{ id: 1, name: 'Notes', revision: 1 }] }),
}))
vi.mock('../shell/undoing.tsx', () => ({ useUndoing: () => ({}) }))
vi.mock('../shell/router.tsx', () => ({
  useGo: () => ({}),
  useAddress: () => ({ entry: 'one' }),
  useWords: (name: string) => [name === 'folder' ? '1' : name === 'path' ? 'Inside/Note.txt' : name === 'draft' ? 'rename' : ''],
}))
vi.mock('../../parts/dialog.tsx', () => ({
  Dialog: ({ title, children }: { title: string; children: ReactNode }) => <><h2>{title}</h2>{children}</>,
}))
vi.mock('./folders.tsx', () => ({ Folders: ({ read }: { read: ReactNode }) => read }))
vi.mock('./preview.tsx', () => ({ Preview: ({ answer }: { answer?: DocsRead }) => typeof answer === 'object' && 'file' in answer ? answer.file.text : null }))

afterEach(() => {
  resetHooks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('an open file goes with its folder and is read again when the folder returns', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('document', new EventTarget())
  let version = 'first'
  store.call.mockImplementation(({ window: { read_docs_folder: { path, known } } }) => {
    if (path && !version) return Promise.reject(new Refused(400, { message: 'Gone.', detail: null }))
    if (path === 'Inside/Note.txt') {
      return Promise.resolve({ file: { kind: 'text', size: version.length, text: version, media: null, links: [], stamp: version } })
    }
    if (known === version) return Promise.resolve({ times: path ? [['Note.txt', 1, version]] : [] })
    return Promise.resolve({ listing: { stamp: version, entries: [], next: null } })
  })
  const draw = () => renderWithHooks(<DocsFolders>{() => null}</DocsFolders>, runEffects)
  draw()
  await vi.advanceTimersByTimeAsync(1_000)
  expect(draw()).toBe('first')
  version = ''
  await vi.advanceTimersByTimeAsync(2_000)
  expect(draw()).toContain('Gone.')
  version = 'second'
  await vi.advanceTimersByTimeAsync(2_000)
  expect(draw()).toBe('second')
})

test('the rename question shows direction changes in the file name on their own line', () => {
  const place = { id: 1, name: 'Notes', revision: 1, agents: false, agent_write: false, hidden: false, write: true, path: null, project: null }
  const html = renderWithHooks(<FileActions place={place} path={'ab\u202ecd.txt'} file="words" />, () => {})
  expect(html).toContain('<h2>Rename file</h2>')
  expect(html).toContain('ab�cd.txt')
})
