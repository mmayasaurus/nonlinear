import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { answerDraft, askOfDraft, choiceOf, questionOf } from './question.tsx'
import { checkDrafts, checkOfDraft, linesLeft, OnlyYou } from './verdict.tsx'

const lines = (...shown: boolean[]) => shown.map((is) => ({ met_at: is ? 1_766_000_000_000 : null }))

test('Accept says which lines it counts although nobody showed them', () => {
  expect(linesLeft([])).toBeNull()
  expect(linesLeft(lines(true, true, true))).toBeNull()
  expect(linesLeft(lines(true, true, false))).toBe('2 of 3 requirements are marked as met. Accepting marks the remaining one as met too.')
  expect(linesLeft(lines(true, false, false))).toBe('1 of 3 requirements is marked as met. Accepting marks the remaining 2 as met too.')
  expect(linesLeft(lines(false, false, false))).toBe('None of the 3 requirements are marked as met. Accepting marks them all as met.')
  expect(linesLeft(lines(false))).toBe('The only requirement hasn’t been marked as met. Accepting the work marks it as met too.')
  expect(linesLeft(lines(true))).toBeNull()
})

test('the drafts of a check go by the check, and say so by their names', () => {
  const first = checkDrafts(1_766_000_000_000)
  const second = checkDrafts(1_766_500_000_000)
  expect(new Set([first.saw, first.missing, second.saw, second.missing]).size).toBe(4)
  expect(checkOfDraft(first.saw)).toEqual({ kind: 'check', finishedAt: 1_766_000_000_000 })
  expect(checkOfDraft(second.missing)).toEqual({ kind: 'send back', finishedAt: 1_766_500_000_000 })
  for (const other of ['comment', 'title', 'answer 12', 'check', 'send back', 'check 12 more', 'recheck 12']) {
    expect(checkOfDraft(other), other).toBeNull()
  }
})

test('the draft of an answer says which question it was for', () => {
  expect(askOfDraft(answerDraft(12))).toBe(12)
  for (const other of ['comment', 'answer', 'answer twelve', 'answer 12 more', 'my answer 12', 'check 12']) {
    expect(askOfDraft(other), other).toBeNull()
  }
})

test('the first line of a choice is the answer, and the rest explains it', () => {
  expect(choiceOf('Keep them for a day')).toEqual({ answer: 'Keep them for a day', why: '' })
  expect(choiceOf(' Keep them for a day \nNothing is lost.\nThey are greyed out.')).toEqual({
    answer: 'Keep them for a day',
    why: 'Nothing is lost. They are greyed out.',
  })
  expect(choiceOf('')).toEqual({ answer: '', why: '' })
})

test('only the first line of a question is asked in big letters', () => {
  expect(questionOf('Which one do you want?')).toEqual({ asked: 'Which one do you want?', more: '' })
  expect(questionOf('I found two ways to do it.\n\n1. Keep them\n2. Remove them\n\nWhich one do you want?')).toEqual({
    asked: 'I found two ways to do it.',
    more: '1. Keep them\n2. Remove them\n\nWhich one do you want?',
  })
})

test('Only you names the checker when the same run did the work', () => {
  const says = (by: string | null, level: string | null, accepts = true) => {
    const issue = { owner_accepts: accepts, own_proof_level: level, waiting_check_by: by }
    return renderToStaticMarkup(createElement(OnlyYou, { issue })).replace(/<[^>]*>/g, '')
  }
  for (const level of [null, 'checks', 'agent', 'owner']) {
    expect(says('agent-b', level)).toBe('agent-b checked this in the same run that did the work. Only you can accept it.')
  }
  expect(says(null, 'owner')).toContain('that was chosen for this issue')
  expect(says(null, null)).toContain('the rules of its team say so')
  expect(says(null, null, false)).toBe('')
})

test('Only you lets a long checker name wrap inside its flex row', () => {
  const long = 'a'.repeat(50)
  const html = renderToStaticMarkup(
    createElement(OnlyYou, { issue: { owner_accepts: true, own_proof_level: null, waiting_check_by: long } }),
  )
  // Words leaves a 50-letter plain Latin name whole, so CSS has to wrap `.only-you > span`.
  expect(html).toContain(`<span>${long} checked this`)
  const css = readFileSync(join(import.meta.dirname, 'verdict.css'), 'utf8')
  const onlyYou = css.slice(css.indexOf('.only-you'))
  expect(onlyYou).toMatch(/>\s*span\s*\{[^}]*min-width:\s*0/s)
  expect(onlyYou).toMatch(/>\s*span\s*\{[^}]*overflow-wrap:\s*anywhere/s)
})
