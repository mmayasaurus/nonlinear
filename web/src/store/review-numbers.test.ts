import { expect, test } from 'vitest'
import { exceptionsOf, numberAbove, numberAt, withNumber } from './review-numbers.ts'

// The same case as `a_project_and_a_type_have_their_own_number_of_reviews` in the core.
test('the page says the number of reviews that the core asks for', () => {
  const line = { project: null, type: null, issues: 'other_kind', pulls: null } as const
  const team = {
    who_checks: [line, { project: null, type: 'chore', issues: 'any_other', pulls: 'nobody' } as const],
    reviewers: {
      rules: [{ project: null, on: true, count: 1, take_next: true, order: [] }],
      numbers: [{ project: null, type: 'docs', count: 0 }, { project: 7, type: null, count: 2 }],
    },
  }
  const needs = (project: number | null, type: string | null) => numberAt(team, { project, type }) ?? numberAbove(team, { project, type }).count
  expect([needs(null, null), needs(null, 'docs'), needs(null, 'chore'), needs(7, null), needs(7, 'docs')]).toEqual([1, 0, 0, 2, 2])
  expect(exceptionsOf(team, new Map([[7, 'Other']])).map(({ project, type }) => [project, type])).toEqual([[null, 'chore'], [null, 'docs'], [7, null]])
  const off = { ...team, reviewers: { ...team.reviewers, rules: team.reviewers.rules.map((rule) => ({ ...rule, on: false })) } }
  const place = { project: 7, type: 'docs' }
  expect(numberAt(off, place) ?? numberAbove(off, place).count).toBe(0)
  expect(numberAt(off, { ...place, type: null })).toBeUndefined()
  const reviewers = withNumber(team, place, 3)
  if (!reviewers) throw new Error('Missing project exception')
  const more = { ...team, reviewers }
  expect(numberAt(more, place)).toBe(3)
  expect(numberAbove(more, place)).toEqual({ count: 2, from: 'the project' })
  // A project with a list of its own has its number there, and loses nothing of the list.
  const own = { ...team, reviewers: { rules: [...team.reviewers.rules, { project: 7, on: true, count: 3, take_next: false, order: [{ agent: 1 }] }] } }
  expect(withNumber(own, { project: 7, type: null }, 0)).toEqual({ rules: [own.reviewers.rules[0], { project: 7, on: false, count: 3, take_next: false, order: [{ agent: 1 }] }] })
})
