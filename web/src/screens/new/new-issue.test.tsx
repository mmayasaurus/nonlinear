import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { basics } from '../../gallery/new-and-find-data.ts'
import { emptyDraft, type IssueDraft } from './draft.ts'
import { NewIssue, type NewIssueProps } from './new-issue.tsx'

// The picker gives back its choices in menu order, even when the first was picked last.
let picker: { label: string; value: number[]; onChange: (ids: number[]) => void }
vi.mock('../../parts/dialog.tsx', () => ({ Dialog: ({ children }: { children: ReactNode }) => children }))
vi.mock('../../parts/picker.tsx', () => ({
  Picker(props: typeof picker) {
    if (props.label === 'Label') picker = props
    return null
  },
}))

test('New issue shows only the last size in a draft and keeps the newly picked size', () => {
  const draft = { ...emptyDraft('one', { team: 'TST', project: null }), labels: [1, 3, 4] }
  const onChange = vi.fn<(draft: IssueDraft) => void>()
  const props = { isOpen: true, draft, basics, onChange, kept: { state: 'saved' }, drafts: [], alike: [], another: false } as unknown as NewIssueProps
  renderToStaticMarkup(<NewIssue {...props} />)
  expect.soft(picker.value).toEqual([1, 4])
  picker.onChange([1, 3, 4])
  expect(onChange).toHaveBeenCalledWith({ ...draft, labels: [1, 3] }, expect.objectContaining({ title: draft.title }))
})

test('New issue shows the parent ID in the heading even without the parent in any store', () => {
  const draft = emptyDraft('sub', { team: 'TST', project: null, parent: 'WEB-1' })
  const props = { isOpen: true, draft, basics, onChange: vi.fn(), kept: { state: 'saved' }, drafts: [], alike: [], another: false } as unknown as NewIssueProps
  expect(renderToStaticMarkup(<NewIssue {...props} />)).toContain('Sub-issue of WEB-1')
})
