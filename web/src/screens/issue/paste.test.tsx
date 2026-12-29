import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import { choices, crew, samples } from '../../gallery/issue-samples.ts'
import type { DropFiles } from '../files/drop.tsx'
import { IssuePage } from './issue-page.tsx'
import type { IssuePageProps } from './props.ts'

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

const draw = (off?: string) => {
  const onAttach = vi.fn<(files: File[]) => void>()
  const uploads = { onAttach }
  const props = { ...samples['page'], choices, crew, writing: { saving: {}, unsaved: [] }, to: {}, uploads, off } as unknown as IssuePageProps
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
