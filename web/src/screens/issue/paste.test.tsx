import { afterEach, expect, test, vi } from 'vitest'
import { isTextPaste, pastedFiles } from '../files/drop.tsx'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('a field on the issue keeps a paste of words and a picture', () => {
  class Field extends EventTarget {
    closest(selector: string) {
      return selector.split(', ').includes('textarea') ? this : null
    }
  }
  vi.stubGlobal('Element', Field)
  const data = (...types: string[]) => ({ types }) as unknown as DataTransfer
  expect(isTextPaste(new Field(), data('Files', 'text/plain'))).toBe(true)
  expect(isTextPaste(new Field(), data('Files'))).toBe(false)
  expect(isTextPaste(new EventTarget(), data('Files', 'text/plain'))).toBe(false)
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 26, 14, 46, 5))
  const picture = new File(['x'], 'image.png', { type: 'image/png' })
  const names = (files: File[]) => pastedFiles(files).map(({ name }) => name)
  expect(names([picture, picture, new File(['1'], 'notes.txt')])).toEqual(['Pasted 2026-12-26 at 14.46.05.png', 'Pasted 2026-12-26 at 14.46.05 (2).png', 'notes.txt'])
  expect(names([picture])).toEqual(['Pasted 2026-12-26 at 14.46.05 (3).png'])
})
