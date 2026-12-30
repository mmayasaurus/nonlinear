import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { Button } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import type { Draft } from '../../parts/drafts.ts'
import { Segments } from '../../parts/segments.tsx'
import { Chip } from '../../parts/tick.tsx'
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

const chips: { label: string; isOn: boolean; onChange: (isOn: boolean) => void }[] = []
const segments: { label: string; value: string | null; onChange: (value: string) => void }[] = []
const dayPicks: { label: string; value: string | null; buttonText: unknown; onChange: (day: string | null) => void }[] = []
const buttons: { text: unknown; isDisabled?: boolean | undefined }[] = []

function inspectFill(form: typeof form5, draft: FormDraft, onChange: (next: FormDraft) => void) {
  captured.length = 0
  chips.length = 0
  segments.length = 0
  dayPicks.length = 0
  buttons.length = 0
  function walk(node: ReactNode) {
    if (Array.isArray(node)) {
      for (const child of node as readonly ReactNode[]) walk(child)
      return
    }
    if (!isValidElement<Record<string, unknown>>(node)) return
    if (node.type === Chip) {
      chips.push({
        label: node.props['children'] as string,
        isOn: node.props['isOn'] as boolean,
        onChange: node.props['onChange'] as (isOn: boolean) => void,
      })
      return
    }
    if (node.type === Segments) {
      segments.push({
        label: node.props['label'] as string,
        value: node.props['value'] as string | null,
        onChange: node.props['onChange'] as (value: string) => void,
      })
      return
    }
    if (node.type === DayPick) {
      const btn = node.props['button'] as ReactElement<{ children?: unknown }> | undefined
      dayPicks.push({
        label: node.props['label'] as string,
        value: node.props['value'] as string | null,
        buttonText: btn?.props.children,
        onChange: node.props['onChange'] as (day: string | null) => void,
      })
      return
    }
    if (node.type === Button) {
      buttons.push({
        text: node.props['children'],
        isDisabled: node.props['isDisabled'] as boolean | undefined,
      })
      return
    }
    if (typeof node.type === 'function') {
      walk((node.type as (props: Record<string, unknown>) => ReactNode)(node.props))
      return
    }
    walk(node.props['children'] as ReactNode)
  }
  function Harness() {
    const el = FormFill({
      isOpen: true,
      onClose: () => undefined,
      form,
      templates: [form5, form7],
      onTemplate: () => undefined,
      draft,
      onChange,
      kept: { state: 'saved' },
      onAttach: () => undefined,
      onCreate: () => undefined,
      isCreating: false,
    }) as ReactElement<{ children?: ReactNode }>
    walk(el.props.children)
    return null
  }
  renderToStaticMarkup(<Harness />)
  const latest = captured.at(-1)
  if (!latest) throw new Error('YouWereWriting did not render.')
  return { lost: latest, chips: [...chips], segments: [...segments], dayPicks: [...dayPicks], buttons: [...buttons] }
}

const orphansOf = (lost: LostProps) =>
  Object.entries(lost.drafts).flatMap(([name, one]) => (lost.gone(name, one) ? [{ key: name, draft: one }] : []))

test('removing one option from a multi-select question keeps it shown across other choices until thrown away, and Undo brings it back', () => {
  const ideaForm = {
    id: 7,
    name: 'An idea',
    asks: [{ name: 'Who is it for?', kind: { some_of: ['Me', 'My agents'] }, needed: false, help: '', fills: 'text' }] as readonly Ask[],
  }
  let draft: FormDraft = {
    id: 'one',
    template: 7,
    answers: [{ template: 7, answers: { 'Who is it for?': ['Me', 'People outside'] } }],
    files: [],
  }
  const onChange = (next: FormDraft) => { draft = next }

  // Initially "Me" is checked and "People outside" is exposed as out of place.
  const first = inspectFill(ideaForm, draft, onChange)
  expect(first.chips.find((c) => c.label === 'Me')?.isOn).toBe(true)
  expect(first.chips.find((c) => c.label === 'My agents')?.isOn).toBe(false)
  const firstOrphans = orphansOf(first.lost)
  expect(firstOrphans.map((o) => o.draft.text)).toEqual(['People outside'])

  // Selecting "My agents" preserves "People outside" in the draft and keeps it shown.
  first.chips.find((c) => c.label === 'My agents')?.onChange(true)
  expect(draft.answers.find((one) => one.template === 7)?.answers['Who is it for?']).toEqual(['Me', 'People outside', 'My agents'])
  const afterPick = inspectFill(ideaForm, draft, onChange)
  expect(afterPick.chips.find((c) => c.label === 'My agents')?.isOn).toBe(true)
  const pickOrphans = orphansOf(afterPick.lost)
  expect(pickOrphans.map((o) => o.draft.text)).toEqual(['People outside'])

  // Throwing "People outside" away removes only the removed option and keeps "Me" and "My agents".
  const orphan = pickOrphans[0]
  if (!orphan) throw new Error('Expected orphan.')
  afterPick.lost.throwAway(orphan.key)
  expect(draft.answers.find((one) => one.template === 7)?.answers['Who is it for?']).toEqual(['Me', 'My agents'])
  const afterThrow = inspectFill(ideaForm, draft, onChange)
  expect(orphansOf(afterThrow.lost)).toEqual([])

  // Unchecking "Me" and then pressing Undo restores "People outside" alongside "My agents".
  afterThrow.chips.find((c) => c.label === 'Me')?.onChange(false)
  const afterUncheck = inspectFill(ideaForm, draft, onChange)
  afterUncheck.lost.write(orphan.key, orphan.draft.text, orphan.draft.from)
  expect(draft.answers.find((one) => one.template === 7)?.answers['Who is it for?']).toEqual(['People outside', 'My agents'])
  const afterUndo = inspectFill(ideaForm, draft, onChange)
  expect(afterUndo.chips.find((c) => c.label === 'My agents')?.isOn).toBe(true)
  expect(orphansOf(afterUndo.lost).map((o) => o.draft.text)).toEqual(['People outside'])
})

test('choosing another option on a single-choice question or one changed from multi-select never drops earlier choices', () => {
  // 1. Single-choice question loses its selected option, then the user picks a remaining one.
  const whereForm = {
    id: 5,
    name: 'Report a bug',
    asks: [{ name: 'Where was it?', kind: { one_of: ['List', 'An issue'] }, needed: true, help: '', fills: 'text' }] as readonly Ask[],
  }
  let draft: FormDraft = {
    id: 'one',
    template: 5,
    answers: [{ template: 5, answers: { 'Where was it?': 'Board' } }],
    files: [],
  }
  const onChange = (next: FormDraft) => { draft = next }

  const before = inspectFill(whereForm, draft, onChange)
  expect(orphansOf(before.lost).map((o) => o.draft.text)).toEqual(['Board'])
  before.segments[0]?.onChange('List')
  const afterList = inspectFill(whereForm, draft, onChange)
  expect(afterList.segments[0]?.value).toBe('List')
  expect(orphansOf(afterList.lost).map((o) => o.draft.text)).toEqual(['Board'])
  // Switching to "An issue" keeps "Board" and does not orphan "List".
  afterList.segments[0]?.onChange('An issue')
  const afterIssue = inspectFill(whereForm, draft, onChange)
  expect(afterIssue.segments[0]?.value).toBe('An issue')
  const boardOrphan = orphansOf(afterIssue.lost)[0]
  expect(boardOrphan?.draft.text).toBe('Board')
  if (!boardOrphan) throw new Error('Expected Board orphan.')
  // Throwing "Board" away leaves "An issue" selected; Undo brings "Board" back without losing "An issue".
  afterIssue.lost.throwAway(boardOrphan.key)
  const afterThrow = inspectFill(whereForm, draft, onChange)
  expect(afterThrow.segments[0]?.value).toBe('An issue')
  expect(orphansOf(afterThrow.lost)).toEqual([])
  afterThrow.lost.write(boardOrphan.key, boardOrphan.draft.text, boardOrphan.draft.from)
  const afterUndo = inspectFill(whereForm, draft, onChange)
  expect(afterUndo.segments[0]?.value).toBe('An issue')
  expect(orphansOf(afterUndo.lost).map((o) => o.draft.text)).toEqual(['Board'])

  // 2. Multi-select question becomes single-choice while two options were selected.
  const narrowed = {
    id: 7,
    name: 'An idea',
    asks: [{ name: 'Who is it for?', kind: { one_of: ['Me', 'My agents'] }, needed: false, help: '', fills: 'text' }] as readonly Ask[],
  }
  draft = {
    id: 'one',
    template: 7,
    answers: [{ template: 7, answers: { 'Who is it for?': ['Me', 'My agents'] } }],
    files: [],
  }
  const narrowBefore = inspectFill(narrowed, draft, onChange)
  expect(narrowBefore.segments[0]?.value).toBeNull()
  expect(orphansOf(narrowBefore.lost).map((o) => o.draft.text)).toEqual(['Me\nMy agents'])
  narrowBefore.segments[0]?.onChange('Me')
  const narrowAfterMe = inspectFill(narrowed, draft, onChange)
  expect(narrowAfterMe.segments[0]?.value).toBe('Me')
  expect(orphansOf(narrowAfterMe.lost).map((o) => o.draft.text)).toEqual(['My agents'])
  // Switching to "My agents" keeps "Me" instead of dropping it.
  narrowAfterMe.segments[0]?.onChange('My agents')
  const narrowAfterAgents = inspectFill(narrowed, draft, onChange)
  expect(narrowAfterAgents.segments[0]?.value).toBe('My agents')
  const meOrphan = orphansOf(narrowAfterAgents.lost)[0]
  expect(meOrphan?.draft.text).toBe('Me')
  if (!meOrphan) throw new Error('Expected Me orphan.')
  narrowAfterAgents.lost.throwAway(meOrphan.key)
  const narrowThrown = inspectFill(narrowed, draft, onChange)
  expect(narrowThrown.segments[0]?.value).toBe('My agents')
  expect(orphansOf(narrowThrown.lost)).toEqual([])
  narrowThrown.lost.write(meOrphan.key, meOrphan.draft.text, meOrphan.draft.from)
  const narrowUndone = inspectFill(narrowed, draft, onChange)
  expect(narrowUndone.segments[0]?.value).toBe('My agents')
  expect(orphansOf(narrowUndone.lost).map((o) => o.draft.text)).toEqual(['Me'])
})

test('an impossible date answer counts as missing, shows Pick a day, and keeps the old text visible until thrown away', () => {
  const dateForm = {
    id: 5,
    name: 'Report a bug',
    asks: [{ name: 'Since when?', kind: 'date', needed: true, help: '', fills: 'text' }] as readonly Ask[],
  }
  let draft: FormDraft = {
    id: 'one',
    template: 5,
    answers: [{ template: 5, answers: { 'Since when?': '2026-02-30' } }],
    files: [],
  }
  const onChange = (next: FormDraft) => { draft = next }

  const before = inspectFill(dateForm, draft, onChange)
  expect(before.dayPicks[0]?.value).toBeNull()
  expect(before.dayPicks[0]?.buttonText).toBe('Pick a day')
  expect(before.buttons.find((b) => b.text === 'Create issue')?.isDisabled).toBe(true)
  expect(orphansOf(before.lost).map((o) => o.draft.text)).toEqual(['2026-02-30'])

  // Picking a real day enables Create while keeping the earlier invalid value shown until thrown away.
  before.dayPicks[0]?.onChange('2026-02-28')
  const afterPick = inspectFill(dateForm, draft, onChange)
  expect(afterPick.dayPicks[0]?.value).toBe('2026-02-28')
  expect(afterPick.buttons.find((b) => b.text === 'Create issue')?.isDisabled).toBe(false)
  expect(orphansOf(afterPick.lost).map((o) => o.draft.text)).toEqual(['2026-02-30'])
})
