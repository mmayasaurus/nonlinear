import { expect, test } from 'vitest'
import type { Ask, FormDraft, TemplateView } from './made-of.ts'
import { answersIn, answersTo, besideName, draftLeft, emptyShape, holesSaid, linesOf, missingIn, notYet, outOfPlace, partsOf, piecesOf, withAnswer } from './words.ts'

test('what stands in square brackets is to fill in, and a link or a box to tick isn’t', () => {
  expect(piecesOf('Where: [the screen or the file], and how')).toEqual([
    { text: 'Where: ', isHole: false }, { text: 'the screen or the file', isHole: true }, { text: ', and how', isHole: false },
  ])
  expect(piecesOf('[a][b]').map(({ isHole }) => isHole)).toEqual([true, true])
  for (const text of ['See [[Delivery notes]]', 'See [the page](https://example.com)', '- [ ] one', '- [x] two', '[]', '[not\nclosed]', '']) {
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

test('an impossible calendar date counts as missing, never goes out, and stays shown as out of place', () => {
  const when = ask('Since when?', true, 'date')
  for (const bad of ['2026-02-30', '2025-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '0000-01-01']) {
    const answers = { 'Since when?': bad }
    expect(missingIn([when], answers), bad).toEqual([when])
    expect(notYet([when], answers), bad).toBe('1 answer is still missing')
    expect(answersTo([when], answers), bad).toEqual({})
    expect(answersIn(form(8, { template: 5, answers }), [when]), bad).toEqual({})
    expect(outOfPlace(form(5, { template: 5, answers }), [when]), bad).toEqual([{ name: 'Since when?', text: bad }])
  }
  // A real leap day is accepted.
  expect(missingIn([when], { 'Since when?': '2024-02-29' })).toEqual([])
  expect(answersTo([when], { 'Since when?': '2024-02-29' })).toEqual({ 'Since when?': '2024-02-29' })
  expect(outOfPlace(form(5, { template: 5, answers: { 'Since when?': '2024-02-29' } }), [when])).toEqual([])
})

test('only the answers to its own questions go out', () => {
  expect(answersTo(asks, { 'What?': ' It jumps ', 'Where?': ['List'], 'Since when?': '', 'Another one?': 'Yes' })).toEqual({ 'What?': 'It jumps', 'Where?': ['List'] })
})

const story = ask('What did you do?', true, 'long_text')
const pickOne = ask('What did you do?', false, { one_of: ['Nothing', 'Something'] })
const form = (template: number, ...answers: FormDraft['answers']): FormDraft => ({ id: 'one', template, answers, files: [] })

test('each form has its own answers, and begins with what another one says that fits', () => {
  const one = withAnswer(form(5), 'What did you do?', 'Something')
  // The same words are an answer in the other form too.
  expect(answersIn({ ...one, template: 8 }, [pickOne])).toEqual({ 'What did you do?': 'Something' })
  const both = withAnswer({ ...one, template: 8 }, 'What did you do?', 'Nothing')
  expect(answersIn(both, [pickOne])).toEqual({ 'What did you do?': 'Nothing' })
  expect(answersIn({ ...both, template: 5 }, [story])).toEqual({ 'What did you do?': 'Something' })
  // Emptied here is empty here, and there is nothing of another form that could stand in for it.
  expect(answersIn(withAnswer(both, 'What did you do?', ''), [pickOne])).toEqual({ 'What did you do?': '' })
  expect(answersIn(form(8, { template: 5, answers: { 'What did you do?': 'A long story' } }), [pickOne])).toEqual({})
  // An answer can be put back into a named form without changing which form is open.
  const back = withAnswer({ ...form(8), answers: [{ template: 5, answers: { 'What did you do?': '' } }] }, 'What did you do?', 'A long story', 5)
  expect(back.template).toBe(8)
  expect(back.answers).toEqual([{ template: 5, answers: { 'What did you do?': 'A long story' } }])
})

test('an issue takes out of the draft only what went into it', () => {
  const draft = form(8, { template: 5, answers: { 'What?': 'It jumps ', 'What did you do?': 'A long story' } }, { template: 8, answers: { 'What did you do?': 'Nothing' } })
  const sent = { template: 8, answers: { 'What?': 'It jumps', 'What did you do?': 'Nothing' }, files: [] }
  expect(draftLeft(draft, sent)).toEqual({ ...draft, template: 5, answers: [{ template: 5, answers: { 'What did you do?': 'A long story' } }] })
  // What was written on since stays, and so does a file that came later.
  expect(draftLeft(form(5, { template: 5, answers: { 'What?': 'It jumps, twice' } }), { ...sent, template: 5 })?.answers).toEqual([{ template: 5, answers: { 'What?': 'It jumps, twice' } }])
  expect(draftLeft({ ...form(8, { template: 8, answers: sent.answers }), files: [{ sha: 'a', name: 'a.png' }] }, sent)?.files).toHaveLength(1)
  expect(draftLeft(form(8, { template: 8, answers: { ...sent.answers, 'Where?': [] } }), sent)).toBeNull()
})

test('filing one form leaves another form’s own matching answers and kept choices alone', () => {
  // Both forms have their own identical answer to the same question: filing form 8 only clears form 8.
  const both = form(
    8,
    { template: 5, answers: { 'What?': 'It jumps', 'Where?': ['Me', 'People outside'] }, kept: { 'How?': 'Mac' } },
    { template: 8, answers: { 'What?': 'It jumps', 'Where?': ['Me'], 'How?': 'Mac' } },
  )
  expect(draftLeft(both, { template: 8, answers: { 'What?': 'It jumps', 'Where?': ['Me'], 'How?': 'Mac' }, files: [] })).toEqual(
    form(5, { template: 5, answers: { 'What?': 'It jumps', 'Where?': ['Me', 'People outside'] }, kept: { 'How?': 'Mac' } }),
  )

  // When form 8 borrows an answer from the latest other form (form 7), an earlier form 5 with the same answer keeps it.
  const three = form(
    8,
    { template: 5, answers: { 'What?': 'It jumps' } },
    { template: 7, answers: { 'What?': 'It jumps', 'Note?': 'Keep' } },
    { template: 8, answers: { 'Where?': 'Mac' } },
  )
  expect(draftLeft(three, { template: 8, answers: { 'What?': 'It jumps', 'Where?': 'Mac' }, files: [] })).toEqual(
    form(7, { template: 5, answers: { 'What?': 'It jumps' } }, { template: 7, answers: { 'Note?': 'Keep' } }),
  )
})

test('an answer whose question is gone, or has other answers now, is found', () => {
  const draft = form(5, { template: 5, answers: { 'What did you do?': 'A long story', 'Where?': ['Shelf'], 'What?': '' } })
  expect(outOfPlace(draft, asks)).toEqual([{ name: 'What did you do?', text: 'A long story' }, { name: 'Where?', text: 'Shelf' }])
  expect(outOfPlace(draft, [story, ask('Where?', true, { some_of: ['Shelf'] })])).toEqual([])
  expect(outOfPlace({ ...draft, template: 8 }, asks)).toEqual([])
})

test('a choice that isn’t offered any more stays out of place even when other chosen options still fit', () => {
  const who = ask('Who is it for?', false, { some_of: ['Me', 'My agents'] })
  const draft = form(7, { template: 7, answers: { 'Who is it for?': ['Me', 'People outside'] } })
  expect(outOfPlace(draft, [who])).toEqual([{ name: 'Who is it for?', text: 'People outside' }])
  expect(answersTo([who], draft.answers[0]?.answers ?? {})).toEqual({ 'Who is it for?': ['Me'] })
  // Submitting only removes what went out, leaving the unoffered choice in the draft.
  expect(draftLeft(draft, { template: 7, answers: { 'Who is it for?': ['Me'] }, files: [] })).toEqual(
    form(7, { template: 7, answers: { 'Who is it for?': ['People outside'] } }),
  )
})

test('a question that had several choices and has only one now keeps what doesn’t fit', () => {
  const who = ask('Who is it for?', true, { one_of: ['Me', 'My agents'] })
  // One fits and one isn't offered any more: the fitting one stays chosen, the other stays out of place.
  const partial = form(7, { template: 7, answers: { 'Who is it for?': ['Me', 'People outside'] } })
  expect(answersTo([who], partial.answers[0]?.answers ?? {})).toEqual({ 'Who is it for?': 'Me' })
  expect(outOfPlace(partial, [who])).toEqual([{ name: 'Who is it for?', text: 'People outside' }])
  // Two fit, so neither can be silently chosen over the other: both stay out of place.
  const both = form(7, { template: 7, answers: { 'Who is it for?': ['Me', 'My agents'] } })
  expect(answersTo([who], both.answers[0]?.answers ?? {})).toEqual({})
  expect(missingIn([who], both.answers[0]?.answers ?? {})).toEqual([who])
  expect(outOfPlace(both, [who])).toEqual([{ name: 'Who is it for?', text: 'Me\nMy agents' }])
})

test('beside its name stands who gets it, or how much is in it', () => {
  const template = (body: TemplateView['body'], default_for: TemplateView['default_for'] = 'nobody'): TemplateView => ({ id: 1, name: 'One', body, default_for, used: 0 })
  expect(besideName(template({ issue: emptyShape }, 'agents'))).toBe('Your agents')
  expect(besideName(template({ issue: emptyShape }))).toBe('')
  expect(besideName(template({ form: { asks } }))).toBe('3 questions')
  expect(besideName(template({ project: { name: '', goal: '', agreement: '', steps: [['Draw it', null]], issues: [] } }))).toBe('1 step, 0 issues')
})
