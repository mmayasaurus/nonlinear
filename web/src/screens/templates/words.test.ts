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
  expect(partsOf(linesOf(' Look at it \n\nWrite the test first\n'), [one])).toEqual([{ ...emptyShape, title: 'Look at it' }, one])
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
