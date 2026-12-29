import { expect, test } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { bandsIn } from './bands.ts'

const [like] = known.projects
if (!like) throw new Error('There is no made-up project.')
const project = (id: number, name: string, starts_on: string | null, due_on: string | null): ProjectView => ({ ...like, id, name, starts_on, due_on })
const today = '2026-12-26'
/** The weeks of December 2026, as they are drawn: "lane: first column + how many, words". */
const drawn = (projects: ProjectView[], from = '2026-11-29', weeks = 6) =>
  bandsIn(projects, from, weeks, today).map((week) => week.map(({ lane, at, days, words }) => `${String(lane)}: ${String(at)}+${String(days)}${words === null ? '' : ` ${words}`}`))

test('as in the drawing: two projects one after the other', () => {
  expect(drawn([project(1, 'Claims and status', '2026-12-14', '2027-01-03'), project(2, 'Phone app', '2027-01-04', '2027-02-08')])).toEqual([
    [], [],
    ['0: 1+6 Claims and status, from December 14'],
    ['0: 0+7'],
    // There is no room for words in the one day that is left of it in the next week.
    ['0: 0+7 Claims and status, until January 3'],
    ['0: 0+1', '0: 1+6 Phone app, from January 4'],
  ])
})

test('a project that began before says its name where it first shows, and its end where that is', () => {
  expect(drawn([project(1, 'A', '2026-01-01', '2027-09-01')], '2026-11-29', 2)).toEqual([['0: 0+7 A, until September 1, 2027'], ['0: 0+7']])
  expect(drawn([project(1, 'A', '2026-12-07', '2026-12-10')], '2026-11-29', 2)).toEqual([[], ['0: 1+4 A, until December 10']])
})

test('with only a beginning or only an end it is a line of one day', () => {
  expect(drawn([project(1, 'A', '2026-12-08', null), project(2, 'B', null, '2026-12-09')], '2026-12-06', 1)).toEqual([['0: 2+1 A, from December 8', '0: 3+1 B, until December 9']])
})

test('without any date, or with an end before its beginning, there is none that would mislead', () => {
  expect(drawn([project(1, 'A', null, null)], '2026-12-06', 1)).toEqual([[]])
  expect(drawn([project(1, 'A', '2026-12-11', '2026-12-08')], '2026-12-06', 1)).toEqual([['0: 2+1 A, until December 8']])
})

test('projects at the same time have a lane each, and keep it within a week', () => {
  expect(drawn([project(1, 'A', '2026-12-06', '2026-12-08'), project(2, 'B', '2026-12-08', '2026-12-10'), project(3, 'C', '2026-12-09', '2026-12-12')], '2026-12-06', 1)).toEqual([
    ['0: 0+3 A, until December 8', '1: 2+3 B, until December 10', '0: 3+4 C, until December 12'],
  ])
})
