import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { Draft } from '../../parts/drafts.ts'
import type { Ask, FormDraft } from './made-of.ts'

import { answerTo } from './words.ts'

interface LostProps {
  drafts: Readonly<Record<string, Draft>>
  gone: (name: string, draft: Draft) => string | null | undefined
  write: (name: string, text: string, from?: string) => void
  throwAway: (name: string) => void
}

const captured: LostProps[] = []
vi.mock('../../parts/dialog.tsx', () => ({
  Dialog: ({ children }: { children: ReactNode }) => <>{children}</>,
}))
vi.mock('../../parts/you-were-writing.tsx', () => ({
  YouWereWriting: (props: LostProps) => {
    captured.push(props)
    return null
  },
}))

const { FormFill } = await import('./fill.tsx')

const form5 = { id: 5, name: 'Report a bug', asks: [{ name: 'What went wrong?', kind: 'text', needed: true, help: '', fills: 'title' }] as readonly Ask[] }
const form7 = { id: 7, name: 'An idea', asks: [{ name: 'What went wrong?', kind: 'text', needed: false, help: '', fills: 'text' }] as readonly Ask[] }

function draw(form: typeof form5, draft: FormDraft, onChange: (next: FormDraft) => void) {
  captured.length = 0
  renderToStaticMarkup(
    <FormFill
      isOpen
      onClose={() => undefined}
      form={form}
      templates={[form5, form7]}
      onTemplate={() => undefined}
      draft={draft}
      onChange={onChange}
      kept={{ state: 'saved' }}
      onAttach={() => undefined}
      onCreate={() => undefined}
      isCreating={false}
    />,
  )
  const latest = captured.at(-1)
  if (!latest) throw new Error('YouWereWriting did not render.')
  return latest
}

test('undoing a thrown-away orphan answer after switching forms restores it into its original form', () => {
  let draft: FormDraft = {
    id: 'one',
    template: 5,
    answers: [{ template: 5, answers: { 'What did you do?': 'A long story', 'Extra question?': 'More words' } }],
    files: [],
  }
  const onChange = (next: FormDraft) => { draft = next }

  // Form 5 has two orphaned answers.
  const first = draw(form5, draft, onChange)
  const orphans = Object.entries(first.drafts).filter(([name, one]) => Boolean(first.gone(name, one)))
  expect(orphans).toHaveLength(2)
  const [firstKey, firstDraft] = orphans[0] ?? []
  const [secondKey, secondDraft] = orphans[1] ?? []
  if (firstKey === undefined || !firstDraft || secondKey === undefined || !secondDraft) throw new Error('Missing orphan entries.')

  // Throw both away, then switch to form 7.
  first.throwAway(firstKey)
  const afterOne = draw(form5, draft, onChange)
  afterOne.throwAway(secondKey)
  draft = { ...draft, template: 7 }

  // Form 7 is now open; pressing "Undo that" calls the latest `write` callback for each thrown key in one turn.
  const onOtherForm = draw(form7, draft, onChange)
  onOtherForm.write(firstKey, firstDraft.text)
  onOtherForm.write(secondKey, secondDraft.text)

  expect(draft.template).toBe(7)
  expect(draft.answers.find((one) => one.template === 5)?.answers).toMatchObject({
    'What did you do?': 'A long story',
    'Extra question?': 'More words',
  })
  expect(draft.answers.find((one) => one.template === 7)).toBeUndefined()
})

test('undoing a thrown-away multi-select orphan answer restores the original array instead of flattened text', () => {
  let draft: FormDraft = {
    id: 'one',
    template: 5,
    answers: [{ template: 5, answers: { 'Where?': ['Board', 'List'], 'Looks like json': '["Board"]' } }],
    files: [],
  }
  const onChange = (next: FormDraft) => { draft = next }

  const first = draw(form5, draft, onChange)
  const orphans = Object.entries(first.drafts).filter(([name, one]) => Boolean(first.gone(name, one)))
  expect(orphans).toHaveLength(2)
  const whereEntry = orphans.find(([name]) => name.includes('Where?'))
  const jsonEntry = orphans.find(([name]) => name.includes('Looks like json'))
  if (!whereEntry || !jsonEntry) throw new Error('Missing orphan entries.')
  const [whereKey, whereDraft] = whereEntry
  const [jsonKey, jsonDraft] = jsonEntry

  first.throwAway(whereKey)
  const afterOne = draw(form5, draft, onChange)
  afterOne.throwAway(jsonKey)

  // Undo restores the multi-select array and keeps the plain text string as a string.
  const afterBoth = draw(form5, draft, onChange)
  afterBoth.write(whereKey, whereDraft.text, whereDraft.from)
  afterBoth.write(jsonKey, jsonDraft.text, jsonDraft.from)

  const restored = draft.answers.find((one) => one.template === 5)?.answers ?? {}
  expect(restored['Where?']).toEqual(['Board', 'List'])
  expect(answerTo({ name: 'Where?', kind: { some_of: ['Board', 'List', 'Phone'] } }, restored)).toEqual(['Board', 'List'])
  expect(restored['Looks like json']).toBe('["Board"]')

  // If the question returns and a new option was picked before Undo, both stay as an array without duplicates.
  afterBoth.write(whereKey, 'Board\nList\n\nPhone', whereDraft.from)
  expect(draft.answers.find((one) => one.template === 5)?.answers['Where?']).toEqual(['Board', 'List', 'Phone'])
})
