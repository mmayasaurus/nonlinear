import type { ClipboardEventHandler, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { choices, crew, samples } from '../../gallery/issue-samples.ts'
import { AllOff } from '../../parts/off.tsx'
import { Toasts } from '../../parts/toast.tsx'
import { IssuePage } from './issue-page.tsx'
import { Means } from './means.tsx'
import type { IssuePageProps } from './props.ts'

// Take the page's paste handler before drawing the parts that need a browser.
type TakesPaste = ReactElement<{ onPaste: ClipboardEventHandler }>
let paste: ClipboardEventHandler
vi.mock('./saving.tsx', async (original) => ({
  ...await original<typeof import('./saving.tsx')>(),
  ThrowAway({ children }: { children: TakesPaste }) {
    paste = children.props.onPaste
    return null
  },
}))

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

/** What the web view gives along with a paste. */
const copied = (files: File[], ...words: string[]) => ({
  files,
  items: files.map((file) => ({ kind: 'file', getAsFile: () => file, webkitGetAsEntry: () => null })),
  types: ['Files', ...words],
})

test('a field on the issue keeps a paste of words and a picture', () => {
  class Field extends EventTarget {
    closest(selector: string) {
      return selector.split(', ').includes('textarea') ? this : null
    }
  }
  vi.stubGlobal('Element', Field)
  const onAttach = vi.fn<(files: File[]) => void>()
  const props = { ...samples['page'], choices, crew, writing: { saving: {}, unsaved: [] }, to: {}, onAttach } as unknown as IssuePageProps
  renderToStaticMarkup(<IssuePage {...props} />)
  const preventDefault = vi.fn()
  const picture = new File(['x'], 'image.png', { type: 'image/png' })
  const event = { target: new Field(), preventDefault, clipboardData: copied([picture], 'text/plain') }
  paste(event as unknown as Parameters<typeof paste>[0])
  expect(preventDefault).not.toHaveBeenCalled()
  expect(onAttach).not.toHaveBeenCalled()
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 26, 14, 46, 5))
  event.clipboardData = copied([picture, picture, new File(['1'], 'notes.txt')])
  paste(event as unknown as Parameters<typeof paste>[0])
  event.clipboardData = copied([picture])
  paste(event as unknown as Parameters<typeof paste>[0])
  expect(onAttach.mock.calls.map(([files]) => files.map(({ name }) => name))).toEqual([
    ['Pasted 2026-12-26 at 14.46.05.png', 'Pasted 2026-12-26 at 14.46.05 (2).png', 'notes.txt'],
    ['Pasted 2026-12-26 at 14.46.05 (3).png'],
  ])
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
