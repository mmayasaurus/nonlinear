import { expect, test } from 'vitest'
import type { Answered } from '../../store/store.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { overBy } from './what-waits.ts'

const ask = (id: number, answered_at: number | null = null) => ({ id, issue: 'TST-1', answered_at }) as AskView
const issue = (asks: AskView[] | undefined, isGone = false) => ({ answer: asks && ({ asks } as IssueView), problem: undefined, isGone }) as Answered<IssueView>

test('a question that is over is as its issue tells it', () => {
  expect(overBy(3, issue([ask(3, 9)]), ask(3))).toEqual(ask(3, 9))
  // Nobody had it open here: somebody began an answer, on another day.
  expect(overBy(3, issue([ask(3, 9)]), undefined)).toEqual(ask(3, 9))
})

test('until its issue is here, or says so too, it stands as it did', () => {
  expect(overBy(3, undefined, ask(3))).toEqual(ask(3))
  expect(overBy(3, issue(undefined), ask(3))).toEqual(ask(3))
  expect(overBy(3, issue([ask(3)]), ask(3))).toEqual(ask(3))
  expect(overBy(3, issue(undefined), undefined)).toBeUndefined()
})

test('it goes with its issue', () => {
  expect(overBy(3, issue(undefined, true), ask(3))).toBeUndefined()
  expect(overBy(3, issue([ask(4)]), ask(3))).toBeUndefined()
})
