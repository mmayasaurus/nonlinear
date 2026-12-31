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

test('New issue keeps the drafts button for the only draft and links to all drafts when only others exist', () => {
  const draft = { ...emptyDraft('only', { team: 'TST', project: null }), title: 'Wash the wool' }
  const only = renderToStaticMarkup(
    <NewIssue
      {...({
        isOpen: true, draft, basics, onChange: vi.fn(), kept: { state: 'saved' },
        drafts: [{ id: 'only', savedAt: 1, title: 'Wash the wool', begins: '' }],
        allDraftsHref: '/drafts', alike: [], another: false,
      } as unknown as NewIssueProps)}
    />,
  )
  expect(only).toContain('1 draft')
  expect(only).not.toContain('Draft saved')

  const empty = emptyDraft('blank', { team: 'TST', project: null })
  const others = renderToStaticMarkup(
    <NewIssue
      {...({
        isOpen: true, draft: empty, basics, onChange: vi.fn(), kept: { state: 'saved' },
        drafts: [], allDraftsHref: '/drafts', otherDrafts: 2, alike: [], another: false,
      } as unknown as NewIssueProps)}
    />,
  )
  expect(others).toContain('href="/drafts"')
  expect(others).toContain('All drafts (2)')
})

test('New issue keeps existing Done means and Files visible in list mode and shows an independently written title', () => {
  const base = {
    ...emptyDraft('list', { team: 'TST', project: null }),
    description: '- First\n- Second',
    list: 'description' as const,
    doneMeans: [{ id: 'd1', text: 'Reviewed by team' }],
    files: [{ sha: 'a'.repeat(64), name: 'notes.txt' }],
  }
  const listMarkup = renderToStaticMarkup(
    <NewIssue
      {...({
        isOpen: true, draft: base, basics, onChange: vi.fn(), kept: { state: 'saved' }, drafts: [], alike: [], another: false,
      } as unknown as NewIssueProps)}
    />,
  )
  expect(listMarkup).toContain('New issues in')
  expect(listMarkup).toContain('Reviewed by team')
  expect(listMarkup).toContain('Added to every selected issue.')
  expect(listMarkup).toContain('notes.txt')
  expect(listMarkup).toContain('Attached to every selected issue.')

  const withTitle = renderToStaticMarkup(
    <NewIssue
      {...({
        isOpen: true, draft: { ...base, title: 'Written in another window' }, basics, onChange: vi.fn(), kept: { state: 'saved' }, drafts: [], alike: [], another: false,
      } as unknown as NewIssueProps)}
    />,
  )
  expect(withTitle).toContain('New issue in')
  expect(withTitle).toContain('Written in another window')
})
