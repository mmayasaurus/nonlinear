import { expect, test } from 'vitest'
import type { LabelView } from '../../wire/LabelView.ts'
import { nameDraft, nameOfGone } from './gone.ts'

const label = (id: number, group: string | null = null, team: string | null = 'TST') => ({ id, name: `Label ${String(id)}`, group, team }) as LabelView
const labels = [label(1), label(2, 'Size'), label(3, 'Tone', 'WEB'), label(4, 'Kind', null)]
const of = (about: string, name: string, text = 'Wool') => nameOfGone({ about, name, text }, 'TST', labels)

test('a name for a label that is gone has no field any more, in no team', () => {
  expect(of('label-9', 'name')).toBe('as the name of a label that isn’t here any more')
  expect(of('label-1', 'name')).toBeNull()
  // Of another team: its field is there.
  expect(of('label-3', 'name')).toBeNull()
  expect(of('TST-9', 'title')).toBeNull()
})

test('a name for a group that is called something else by now', () => {
  expect(of('team-TST', nameDraft('How big'))).toBe('as another name for the group How big, which isn’t here any more')
  for (const there of ['Size', 'Kind']) expect(of('team-TST', nameDraft(there))).toBeNull()
  // A group of another team is none here, and what another team has is said there.
  expect(of('team-TST', nameDraft('Tone'))).not.toBeNull()
  expect(of('team-WEB', nameDraft('How big'))).toBeNull()
  // It was saved: the group has this very name.
  expect(of('team-TST', nameDraft('How big'), ' Size ')).toBeNull()
  expect(of('team-TST', 'a/b disposable')).not.toBeNull()
  expect(of('team-TST', 'new label name')).toBeNull()
})
