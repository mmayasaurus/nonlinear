import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import type { FoldersProps } from '../screens/folders/folders.tsx'
import type { OpenNote, OpenText } from '../screens/folders/made-of.ts'

// Stub window before importing gallery modules that read window.location.search at module load.
const stubWindow = () =>
  Object.assign(new EventTarget(), {
    location: { search: '', hash: '' },
    matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  })
vi.stubGlobal('window', stubWindow())
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))

const { FolderScreens } = await import('./folders.tsx')

afterEach(() => {
  vi.unstubAllGlobals()
  vi.stubGlobal('window', stubWindow())
})

function findFolders(node: unknown): FoldersProps | undefined {
  if (!node || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findFolders(child)
      if (found) return found
    }
    return undefined
  }
  const el = node as ReactElement<{ children?: unknown; useNote?: unknown; useText?: unknown }>
  if (typeof el.props.useNote === 'function' && typeof el.props.useText === 'function') {
    return el.props as unknown as FoldersProps
  }
  return findFolders(el.props.children)
}

test('each note and each text file in the gallery has a draft and page number of its own', () => {
  let firstNote: OpenNote | undefined
  let secondNote: OpenNote | undefined
  let firstText: OpenText | undefined
  let secondText: OpenText | undefined

  function Host() {
    const props = findFolders(FolderScreens())
    if (!props) throw new Error('Folders not found')
    const { useNote, useText } = props
    firstNote = useNote('Work/Ideas for the phone.md', false)
    firstNote.text.onChange('Draft only for Ideas')
    firstNote.writing.write('how', 'Checked Ideas')
    secondNote = useNote('Work/Colors.md', false)

    firstText = useText('Work/count-words.js')
    firstText.writing.onChange('Draft only for count-words')
    secondText = useText('Work/other.js')
    return null
  }

  renderToStaticMarkup(<Host />)
  expect(firstNote?.page?.id).not.toBe(secondNote?.page?.id)
  expect(secondNote?.text.isWritten).toBe(false)
  expect(secondNote?.text.value).not.toContain('Draft only for Ideas')
  expect(secondNote?.writing.drafts).toEqual({})
  expect(secondText?.writing.isWritten).toBe(false)
  expect(secondText?.writing.value).not.toContain('Draft only for count-words')
})
