import { expect, test } from 'vitest'
import { emptyField, finished, withChoice, withMovedChoices, type FieldDraft } from './field-draft.ts'

const draft: FieldDraft = {
  name: ' How much it helps ', kind: 'one_of', agents: true,
  choices: [{ key: '1', name: 'A lot', color: 'done' }, { key: '2', name: 'Some', color: 'rev' }, { key: '3', name: '  ', color: 'mut' }],
}

test('a field needs a name, and one with choices needs a choice', () => {
  expect(finished(emptyField, [])).toEqual({ missing: null })
  expect(finished({ ...draft, choices: [] }, [])).toEqual({ missing: null })
  expect(finished({ ...draft, kind: 'number' }, [])).toEqual({ field: { name: 'How much it helps', kind: 'number', agents_may_set: true, choices: [] } })
})

test('lines without a name are left out, and the order stays', () => {
  expect(finished(draft, [])).toEqual({ field: { name: 'How much it helps', kind: 'one_of', agents_may_set: true, choices: [{ name: 'A lot', color: 'done' }, { name: 'Some', color: 'rev' }] } })
})

test('a name is used once, in big letters or small', () => {
  expect(finished(draft, ['how much it HELPS'])).toMatchObject({ twice: true })
  expect(finished({ ...draft, choices: [...draft.choices, { key: '4', name: 'some', color: 'mut' }] }, [])).toEqual({ missing: 'Two choices have the same name. Change one of them.' })
})

test('another choice has a key and a color of its own', () => {
  const more = withChoice(withChoice(draft)).choices
  expect(more.map(({ key }) => key)).toEqual(['1', '2', '3', '4', '5'])
  expect(new Set(more.map(({ color }) => color)).size).toBe(5)
})

test('choices are moved before and after others', () => {
  const keys = (one: FieldDraft) => one.choices.map(({ key }) => key).join('')
  expect(keys(withMovedChoices(draft, new Set(['3']), '1', 'before'))).toBe('312')
  expect(keys(withMovedChoices(draft, new Set(['1']), '3', 'after'))).toBe('231')
  expect(keys(withMovedChoices(draft, new Set(['1']), '1', 'after'))).toBe('123')
})
