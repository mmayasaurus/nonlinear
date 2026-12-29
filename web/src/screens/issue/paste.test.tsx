import type { ClipboardEventHandler, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { samples } from '../../gallery/issue-samples.ts'
import { AllOff } from '../../parts/off.tsx'
import { Toasts } from '../../parts/toast.tsx'
import { isTextPaste, pastedFiles } from '../files/drop.tsx'
import { Means } from './means.tsx'
import type { IssuePageProps } from './props.ts'

type TakesPaste = ReactElement<{ onPaste: ClipboardEventHandler }>
let paste: ClipboardEventHandler

// Take the paste handler of the small window around the button of a line.
const onFile = vi.fn()
type WithFile = { onFile: (file: File | null) => void }
vi.mock('./pieces.tsx', async (original) => ({
  ...await original<typeof import('./pieces.tsx')>(),
  Goes({ children }: { children: ReactElement<WithFile, (props: WithFile) => TakesPaste> }) {
    paste = children.type({ ...children.props, onFile }).props.onPaste
    return null
  },
}))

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

const copied = (files: File[], ...words: string[]) => ({
  files,
  items: files.map((file) => ({ kind: 'file', getAsFile: () => file, webkitGetAsEntry: () => null })),
  types: ['Files', ...words],
})

test('a picture pasted as proof while Nonlinear is away stays out, with the same reason as on the issue', () => {
  class Dialog extends EventTarget {
    closest(selector: string) {
      return selector.includes('[role=dialog]') ? this : null
    }
  }
  vi.stubGlobal('Element', Dialog)
  const off = 'Not while Nonlinear doesn’t answer'
  const props = { ...samples['stuck'], writing: { drafts: {}, saving: {}, unsaved: [] }, to: {}, onMeans: vi.fn() } as unknown as IssuePageProps
  renderToStaticMarkup(<AllOff value={off}><Means {...props} /></AllOff>)
  const preventDefault = vi.fn()
  const event = { target: new Dialog(), preventDefault, clipboardData: copied([new File(['x'], 'image.png', { type: 'image/png' })]) }
  paste(event as unknown as Parameters<typeof paste>[0])
  expect(preventDefault).toHaveBeenCalled()
  expect(onFile).not.toHaveBeenCalled()
  const notice = renderToStaticMarkup(<Toasts />)
  expect(notice).toContain('The file wasn’t added')
  expect(notice).toContain(off)
})
