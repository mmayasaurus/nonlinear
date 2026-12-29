import { expect, test } from 'vitest'
import { draftAfter } from '../../parts/drafts.ts'
import { cleaned, draftOf, isSame, NEW, read, textOf, textOfDraft, wordsOf } from './draft.ts'
import type { RuleView } from './made-of.ts'

const rule: RuleView = {
  id: 2, name: 'Database work', on: false, times: 9, switched_off: null,
  only_if: [{ by: 'label', is: true, any: [4] }], then: [{ set: { field: 'priority', to: 2 } }],
}
const words = wordsOf(rule)

test('a rule is a text and comes back as it was', () => {
  expect(read(textOf(words))).toEqual({ words, others: [] })
  for (const odd of ['', 'Mine', 'null', '{}', '{"name":"Mine"}']) expect(read(odd).words).toBeUndefined()
})

test('a yes takes away only what was sent, and the rest goes on from there', () => {
  const sent = textOf({ ...words, name: 'Mine ', on: true, before: 1 })
  expect(draftAfter({ from: textOf(words), text: sent }, sent)).toBeNull()
  const more = textOf({ ...words, name: 'Mine, and more', on: true, before: 1 })
  const left = draftAfter({ from: textOf(words), text: more }, sent)
  if (!left) throw new Error('What was written on is gone.')
  const [now, from] = [read(left.text).words, read(left.from).words]
  if (!now) throw new Error('It can’t be read.')
  const draft = draftOf('2', { words: now, from })
  expect(draft.name).toBe('Mine, and more')
  // It says what the server keeps of what was sent, and doesn't move it a second time.
  expect(draft.from).toMatchObject({ name: 'Mine', on: true })
  expect(draft.before).toBeNull()
})

test('whoever saves a rule turns it on, and says that it was off', () => {
  const draft = draftOf('2', { words, from: words })
  expect(draft.from?.on).toBe(false)
  expect(read(textOfDraft(draft)).words?.on).toBe(true)
  expect(draftOf(NEW, { words, from: undefined })).toMatchObject({ id: null, from: null })
})

test('spaces at the ends and a condition that asks nothing are no difference', () => {
  const same = { ...words, name: ' Database work ', only_if: [...words.only_if, { by: 'type' as const, is: true, any: [] }] }
  expect(isSame(words, same)).toBe(true)
  expect(cleaned(same)).toEqual(words)
  expect(isSame(words, { ...words, name: 'Database' })).toBe(false)
  expect(isSame(words, { ...words, then: [] })).toBe(false)
})

test('if two windows wrote at once, the last one counts and the other one isn’t lost', () => {
  const [a, b] = [textOf({ ...words, name: 'One' }), textOf({ ...words, name: 'Another' })]
  expect(read(`${a}\n\n${b}`)).toEqual({ words: { ...words, name: 'Another' }, others: [a] })
  // An unparseable trailing piece never leaves `words` missing while `others` is non-empty.
  expect(read(`${a}\n\nnot json`)).toEqual({ words: { ...words, name: 'One' }, others: [] })
  expect(read(`${a}\n\n${b}\n\nnot json`)).toEqual({ words: { ...words, name: 'Another' }, others: [a] })
})
