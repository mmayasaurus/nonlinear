import type { ClipboardEventHandler, ComponentProps, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { choices, crew, samples } from '../../gallery/issue-samples.ts'
import { AllOff } from '../../parts/off.tsx'
import { Toasts } from '../../parts/toast.tsx'
import type { DropFiles } from '../files/drop.tsx'
import { IssuePage } from './issue-page.tsx'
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

// How a paste is told apart from words, and a file from a folder: ../files/paste.test.ts. This is
// about what the page of an issue gives to the part that does it.
let given: ComponentProps<typeof DropFiles> | undefined
vi.mock('../files/drop.tsx', async (original) => ({
  ...await original<typeof import('../files/drop.tsx')>(),
  DropFiles(props: ComponentProps<typeof DropFiles>) {
    given = props
    return null
  },
}))

beforeEach(() => {
  given = undefined
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const draw = (off?: string) => {
  const onAttach = vi.fn<(files: File[]) => void>()
  const uploads = { onAttach }
  const props = { ...samples['page'], choices, crew, writing: { drafts: {}, saving: {}, unsaved: [] }, to: {}, uploads, off } as unknown as IssuePageProps
  renderToStaticMarkup(<IssuePage {...props} />)
  return onAttach
}

test('what is pasted or dropped anywhere on the page of an issue goes on that issue', () => {
  const onAttach = draw()
  const picture = new File(['x'], 'image.png', { type: 'image/png' })
  given?.onAttach([picture])
  expect(onAttach.mock.calls).toEqual([[[picture]]])
  expect(given).toMatchObject({ issue: samples['page']?.issue.id, off: undefined })
})

test('while nothing can be changed, the page says why nothing can be attached', () => {
  draw('Nonlinear is away')
  expect(given?.off).toBe('Nonlinear is away')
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
