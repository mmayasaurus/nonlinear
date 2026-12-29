import { expect, test } from 'vitest'
import type { Ask, TemplateView } from './made-of.ts'
import { answersTo, besideName, emptyShape, holesSaid, linesOf, missingIn, notYet, partsOf, piecesOf } from './words.ts'

test('what stands in square brackets is to fill in, and a link or a box to tick isn’t', () => {
  expect(piecesOf('Where: [the screen or the file], and how')).toEqual([
    { text: 'Where: ', isHole: false }, { text: 'the screen or the file', isHole: true }, { text: ', and how', isHole: false },
  ])
  expect(piecesOf('[a][b]').map(({ isHole }) => isHole)).toEqual([true, true])
  for (const text of ['See [the page](https://example.com)', '- [ ] one', '- [x] two', '[]', '[not\nclosed]', '']) {
    expect(piecesOf(text).filter(({ isHole }) => isHole), text).toEqual([])
    expect(piecesOf(text).map((piece) => piece.text).join('')).toBe(text)
  }
  expect(holesSaid('What I saw: [in one sentence]\nWhere: [the file]')).toBe('What I saw: to fill in: in one sentence, Where: to fill in: the file')
})

test('a sub-issue whose title stays keeps what it had', () => {
  const one = { ...emptyShape, title: 'Write the test first', priority: 2 }
  expect(partsOf(linesOf(' Look at it \n\nWrite the test first\n'), [one])).toEqual({ parts: [{ ...emptyShape, title: 'Look at it' }, one], gone: [] })
})

test('a corrected title changes only the title, and what is left over goes to what is left over', () => {
  const [a, b, c] = ['Draw it', 'Build it', 'Try it'].map((title, i) => ({ ...emptyShape, title, priority: i + 1, done_means: [`${title}: done`] }))
  if (!a || !b || !c) throw new Error('Three were made.')
  expect(partsOf(['Draw it.', 'Build it', 'Try it'], [a, b, c])).toEqual({ parts: [{ ...a, title: 'Draw it.' }, b, c], gone: [] })
  // Equal titles first, wherever they stand.
  expect(partsOf(['Try it', 'Draw them', 'Build them'], [a, b, c])).toEqual({ parts: [c, { ...a, title: 'Draw them' }, { ...b, title: 'Build them' }], gone: [] })
  expect(partsOf(['Try it'], [a, b, c])).toEqual({ parts: [c], gone: [a, b] })
  expect(partsOf(['Draw it', 'Draw it'], [a])).toEqual({ parts: [a, { ...emptyShape, title: 'Draw it' }], gone: [] })
  expect(partsOf([], [a])).toEqual({ parts: [], gone: [a] })
})

const ask = (name: string, needed: boolean, kind: Ask['kind'] = 'text'): Ask => ({ name, kind, needed, help: '', fills: 'text' })
const asks = [ask('What?', true), ask('Read this first', true, 'only_text'), ask('Where?', true, { some_of: ['Board', 'List'] }), ask('Since when?', false, 'date')]

test('a form says how many answers it still needs, and that a text is no question', () => {
  expect(notYet(asks, {})).toBe('2 answers are still missing')
  expect(notYet(asks, { 'What?': ' ', 'Where?': ['List'] })).toBe('1 answer is still missing')
  expect(missingIn(asks, { 'What?': 'It jumps', 'Where?': [] }).map(({ name }) => name)).toEqual(['Where?'])
  expect(notYet(asks, { 'What?': 'It jumps', 'Where?': ['List'] })).toBeUndefined()
  // Nothing at all makes no issue, also if no answer is needed.
  expect(notYet([ask('Since when?', false, 'date')], { 'What?': 'of another form' })).toBe('Nothing is filled in yet')
})

test('what isn’t among the choices, or is of another kind, is no answer', () => {
  const where = ask('Where was it?', true, { one_of: ['Phone', 'Mac'] })
  const who = ask('Who is it for?', true, { some_of: ['Me', 'My agents'] })
  const when = ask('Since when?', true, 'date')
  const old = { 'Where was it?': 'Board', 'Who is it for?': ['People outside'], 'Since when?': 'for ages' }
  expect(missingIn([where, who, when], old)).toEqual([where, who, when])
  expect(answersTo([where, who, when], old)).toEqual({})
  // Of several the ones that are there count.
  expect(answersTo([who], { 'Who is it for?': ['Me', 'People outside'] })).toEqual({ 'Who is it for?': ['Me'] })
  expect(answersTo([ask('Who is it for?', true)], { 'Who is it for?': ['Me'] })).toEqual({})
  expect(answersTo([where, when], { 'Where was it?': 'Mac', 'Since when?': '2026-12-28' })).toEqual({ 'Where was it?': 'Mac', 'Since when?': '2026-12-28' })
})

test('only the answers to its own questions go out', () => {
  expect(answersTo(asks, { 'What?': ' It jumps ', 'Where?': ['List'], 'Since when?': '', 'Another one?': 'Yes' })).toEqual({ 'What?': 'It jumps', 'Where?': ['List'] })
})

test('beside its name stands who gets it, or how much is in it', () => {
  const template = (body: TemplateView['body'], default_for: TemplateView['default_for'] = 'nobody'): TemplateView => ({ id: 1, name: 'One', body, default_for, used: 0 })
  expect(besideName(template({ issue: emptyShape }, 'agents'))).toBe('Your agents')
  expect(besideName(template({ issue: emptyShape }))).toBe('')
  expect(besideName(template({ form: { asks } }))).toBe('3 questions')
  expect(besideName(template({ project: { name: '', goal: '', agreement: '', steps: [['Draw it', null]], issues: [] } }))).toBe('1 step, 0 issues')
})
