import { afterEach, expect, test, vi } from 'vitest'
import { isTextPaste, pastedFiles, taken } from './drop.tsx'

// That the page of an issue goes by these is tried in WebKit: tests/files.spec.ts and
// tests/issue.spec.ts.

class Field extends EventTarget {
  closest(selector: string) {
    return selector.split(', ').includes('textarea') ? this : null
  }
}

/** What the web view gives along with a paste or a drop. A folder is among the files as well. */
const copied = (files: File[], folders: File[] = []) => ({
  files: [...files, ...folders],
  items: [...files, ...folders].map((file) => ({
    kind: 'file',
    getAsFile: () => file,
    webkitGetAsEntry: () => ({ isDirectory: folders.includes(file) }),
  })),
}) as unknown as DataTransfer

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('a field keeps a paste of words and a picture, and gives a picture alone away', () => {
  vi.stubGlobal('Element', Field)
  const data = (...types: string[]) => ({ types }) as unknown as DataTransfer
  expect(isTextPaste(new Field(), data('Files', 'text/plain'))).toBe(true)
  expect(isTextPaste(new Field(), data('Files'))).toBe(false)
  expect(isTextPaste(new EventTarget(), data('Files', 'text/plain'))).toBe(false)
})

test('a folder among the files is told apart, and never taken for one of them', () => {
  const [log, picture, folder] = [new File(['1'], 'log.txt'), new File(['x'], 'a.png'), new File([], 'screenshots')]
  expect(taken(copied([log, picture]))).toEqual({ files: [log, picture], folders: 0 })
  expect(taken(copied([log, picture], [folder]))).toEqual({ files: [log, picture], folders: 1 })
  expect(taken(copied([], [folder]))).toEqual({ files: [], folders: 1 })
})

test('pictures that are pasted in the same second get names of their own, also in two pastes', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 26, 14, 46, 5))
  const picture = new File(['x'], 'image.png', { type: 'image/png' })
  const names = (files: File[]) => pastedFiles(files).map(({ name }) => name)
  expect(names([picture, picture, new File(['1'], 'notes.txt')])).toEqual(['Pasted 2026-12-26 at 14.46.05.png', 'Pasted 2026-12-26 at 14.46.05 (2).png', 'notes.txt'])
  expect(names([picture])).toEqual(['Pasted 2026-12-26 at 14.46.05 (3).png'])
})
