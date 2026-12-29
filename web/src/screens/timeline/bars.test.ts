import { afterEach, describe, expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { PlannedRow } from '../calendar/moves.ts'
import type { Group } from '../issues/arrange.ts'
import { barChanged, bars, outside, shifted, shiftedSpan, spanOf, spanSaid, unfolded, whyNot, type Bar } from './bars.ts'

const [[like], [first]] = [madeUp, known.projects]
if (!like || !first) throw new Error('There is nothing made up.')
const today = '2026-12-26'
const noon = (day: string) => new Date(`${day}T12:00`).getTime()
const issue = (id: string, more: Partial<PlannedRow>): PlannedRow => ({ ...like, id, due_on: null, status_kind: 'todo', finished_at: null, project: 1, flags: [], ...more })
const project = (id: number, more: Partial<ProjectView> = {}): ProjectView => ({ ...first, id, name: `Project ${String(id)}`, starts_on: null, due_on: null, ...more })
const group = (id: number | null, rows: PlannedRow[]): Group => ({ id: `project ${String(id)}`, of: { by: 'project', project: id }, rows: rows.map((row) => ({ ...row, project: id })) })

const own = process.env['TZ']
afterEach(() => {
  if (own === undefined) delete process.env['TZ']
  else process.env['TZ'] = own
})

describe('where an issue begins and ends', () => {
  const span = (more: Partial<PlannedRow>) => {
    const { from, to, begin, end } = spanOf(issue('TST-1', more), today)
    return [from, to, begin, end]
  }
  const [starts_on, began_at, finished_at] = ['2026-12-14', noon('2026-12-15'), noon('2026-12-20')]
  test('planned, and due', () => { expect(span({ starts_on, due_on: '2026-12-18' })).toEqual(['2026-12-14', '2026-12-18', 'planned', 'due']) })
  test('planned, and finished', () => { expect(span({ starts_on, finished_at, status_kind: 'done' })).toEqual(['2026-12-14', '2026-12-20', 'planned', 'finished']) })
  test('planned, and going on', () => { expect(span({ starts_on })).toEqual(['2026-12-14', today, 'planned', 'open']) })
  test('begun, and due', () => { expect(span({ began_at, due_on: '2026-12-18' })).toEqual(['2026-12-15', '2026-12-18', 'began', 'due']) })
  test('begun, and finished', () => { expect(span({ began_at, finished_at, status_kind: 'done' })).toEqual(['2026-12-15', '2026-12-20', 'began', 'finished']) })
  test('no beginning: only a mark on its due date, or none at all', () => {
    expect(span({ due_on: '2027-01-04' })).toEqual([null, '2027-01-04', 'none', 'due'])
    expect(span({})).toEqual([null, null, 'none', 'open'])
  })
  test('what was planned counts before what happened', () => { expect(span({ starts_on, began_at, due_on: '2026-12-18' })[0]).toBe('2026-12-14') })
  test('one that is planned for later and has no end is one day wide', () => { expect(span({ starts_on: '2027-01-04' })).toEqual(['2027-01-04', '2027-01-04', 'planned', 'open']) })
  test('an end before the beginning is one day, on the end', () => { expect(span({ starts_on: '2026-12-20', due_on: '2026-12-18' })).toEqual(['2026-12-18', '2026-12-18', 'planned', 'due']) })

  test('the day that somebody began is the day here, not in London', () => {
    process.env['TZ'] = 'America/Los_Angeles'
    expect(span({ began_at: Date.UTC(2026, 11, 16, 5), due_on: '2026-12-18' })[0]).toBe('2026-12-15')
    process.env['TZ'] = 'Pacific/Kiritimati'
    expect(span({ began_at: Date.UTC(2026, 11, 15, 12), due_on: '2026-12-18' })[0]).toBe('2026-12-16')
  })
})

describe('the lines', () => {
  const said = (all: readonly Bar[]) => all.map((bar) => (bar.kind === 'issue' ? bar.row.id : bar.kind === 'loose' ? `${String(bar.rows.length)} without dates` : (bar.project?.name ?? 'No project')))
  const projects = [project(1, { starts_on: '2026-12-14', due_on: '2027-01-03' }), project(2), project(3)]
  const groups = [
    group(2, [issue('TST-5', { due_on: '2026-12-30' })]),
    group(null, [issue('TST-6', { due_on: '2026-12-30' })]),
    group(1, [issue('TST-1', { due_on: '2026-12-30' }), issue('TST-2', {}), issue('TST-3', { due_on: '2026-12-24' }), issue('TST-4', {})]),
  ]
  test('each project in the order that it has, with its issues, and those without dates counted at its end', () => {
    expect(said(bars(groups, projects, today))).toEqual(['Project 1', 'TST-1', 'TST-3', '2 without dates', 'Project 2', 'TST-5', 'Project 3', 'No project', 'TST-6'])
  })
  test('issues of a project that nobody knows stand with those of none, all in the order of the view', () => {
    const mixed: Group = { id: 'all', of: { by: 'nothing' }, rows: [8, null, 9, 8, null].map((of, i) => issue(`TST-${String(i + 1)}`, { due_on: '2026-12-30', project: of })) }
    expect(said(bars([mixed], [], today))).toEqual(['No project', 'TST-1', 'TST-2', 'TST-3', 'TST-4', 'TST-5'])
  })
  test('what is folded away isn’t there, and its project is', () => {
    expect(said(unfolded(bars(groups, projects, today), [1, 0]))).toEqual(['Project 1', 'Project 2', 'TST-5', 'Project 3', 'No project'])
  })
  test('how late an issue and a project are', () => {
    const late = bars([group(1, [issue('TST-1', { due_on: '2026-12-24' }), issue('TST-2', { due_on: '2026-12-24', status_kind: 'done' }), issue('TST-3', { due_on: today })])],
      [project(1, { due_on: '2026-12-25' }), project(2, { due_on: '2026-12-25', state: 'completed' })], today)
    expect(late.map((bar) => (bar.kind === 'loose' ? null : bar.late))).toEqual([1, 2, 0, 0, 0])
  })
})

const changes = (edit: Edit | null) => edit?.changes.map(({ field, from, to }) => `${field} ${JSON.stringify(from)} > ${JSON.stringify(to)}`) ?? null
describe('moving', () => {
  const both = issue('TST-1', { starts_on: '2026-12-28', due_on: '2027-01-02' })
  test('a bar moves both dates in one change, and neither is ever after the other', () => {
    expect(changes(shifted(both, 3, 'all', today))).toEqual(['due_on "2027-01-02" > "2027-01-05"', 'starts_on "2026-12-28" > "2026-12-31"'])
    expect(changes(shifted(both, -3, 'all', today))).toEqual(['starts_on "2026-12-28" > "2026-12-25"', 'due_on "2027-01-02" > "2026-12-30"'])
    expect(shifted(both, 0, 'all', today)).toBeNull()
  })
  test('an end moves alone, and stops at the beginning', () => {
    expect(changes(shifted(both, 2, 'end', today))).toEqual(['due_on "2027-01-02" > "2027-01-04"'])
    expect(changes(shifted(both, -9, 'end', today))).toEqual(['due_on "2027-01-02" > "2026-12-28"'])
    const oneDay = issue('TST-1', { starts_on: '2026-12-28', due_on: '2026-12-28' })
    expect(shifted(oneDay, -1, 'end', today)).toBeNull()
  })
  test('what happened stays: only the due date moves, and not before it', () => {
    const begun = issue('TST-1', { began_at: noon('2026-12-21'), due_on: '2026-12-28' })
    expect(changes(shifted(begun, 2, 'all', today))).toEqual(['due_on "2026-12-28" > "2026-12-30"'])
    expect(changes(shifted(begun, -20, 'all', today))).toEqual(['due_on "2026-12-28" > "2026-12-21"'])
    const done = issue('TST-1', { began_at: noon('2026-12-15'), finished_at: noon('2026-12-20'), status_kind: 'done' })
    expect(shifted(done, 2, 'all', today)).toBeNull()
    expect(shifted(done, 2, 'end', today)).toBeNull()
  })
  test('an open end gets a due date, counted from where it is drawn', () => {
    const open = issue('TST-1', { starts_on: '2026-12-14' })
    expect(changes(shifted(open, 4, 'end', today))).toEqual(['due_on null > "2026-12-30"'])
    expect(changes(shifted(open, 1, 'all', today))).toEqual(['starts_on "2026-12-14" > "2026-12-15"'])
  })
  test('dragging an open-ended bar recomputes its open end without making a due date', () => {
    const future = issue('TST-1', { starts_on: '2027-01-04' })
    const futureSpan = spanOf(future, today)
    expect(shiftedSpan(futureSpan, 2, 'all', today)).toEqual({ from: '2027-01-06', to: '2027-01-06', begin: 'planned', end: 'open' })
    expect(shiftedSpan(futureSpan, -2, 'all', today)).toEqual({ from: '2027-01-02', to: '2027-01-02', begin: 'planned', end: 'open' })
    expect(shiftedSpan(futureSpan, -12, 'all', today)).toEqual({ from: '2026-12-23', to: today, begin: 'planned', end: 'open' })
    expect(changes(shifted(future, 2, 'all', today))).toEqual(['starts_on "2027-01-04" > "2027-01-06"'])
    const past = issue('TST-1', { starts_on: '2026-12-24' })
    expect(shiftedSpan(spanOf(past, today), 4, 'all', today)).toEqual({ from: '2026-12-28', to: '2026-12-28', begin: 'planned', end: 'open' })
    expect(changes(shifted(past, 4, 'all', today))).toEqual(['starts_on "2026-12-24" > "2026-12-28"'])
    const finished = issue('TST-1', { starts_on: '2026-12-14', finished_at: noon('2026-12-20'), status_kind: 'done' })
    expect(shiftedSpan(spanOf(finished, today), 10, 'all', today)).toEqual({ from: '2026-12-20', to: '2026-12-20', begin: 'planned', end: 'finished' })
  })
  test('an end that would still be before the start isn’t moved, and it says why', () => {
    const early = issue('TST-1', { starts_on: '2027-01-10', due_on: '2026-12-31' })
    expect(shifted(early, 1, 'end', today)).toBeNull()
    expect(whyNot(early, 1, 'end', today)).toBe('TST-1 would be due January 1, before it starts on January 10, so nothing was moved.')
    // Far enough it is in time, and as a whole it always is.
    expect(changes(shifted(early, 10, 'end', today))).toEqual(['due_on "2026-12-31" > "2027-01-10"'])
    expect(changes(shifted(early, 1, 'all', today))).toEqual(['due_on "2026-12-31" > "2027-01-01"', 'starts_on "2027-01-10" > "2027-01-01"'])
    expect(whyNot(early, 1, 'all', today)).toBeNull()
  })
  test('why an end goes no further back', () => {
    const oneDay = issue('TST-1', { starts_on: '2026-12-28', due_on: '2026-12-28' })
    expect(whyNot(oneDay, -1, 'end', today)).toBe('TST-1 ends on the day it begins, so its end can’t go back any further.')
    expect(whyNot(project(7, { starts_on: '2026-12-28', due_on: '2026-12-28' }), -1, 'end', today)).toBe('Project 7 ends on the day it begins, so its end can’t go back any further.')
    expect(whyNot(both, -9, 'end', today)).toBeNull()
    expect(whyNot(both, 0, 'end', today)).toBeNull()
    expect(whyNot(issue('TST-1', { began_at: noon('2026-12-15') }), 1, 'all', today)).toBe('It has no date there that can be moved.')
  })
  test('a project moves alone', () => {
    const one = project(7, { starts_on: '2026-12-28', due_on: '2027-01-25' })
    const edit = shifted(one, 1, 'all', today)
    expect(edit?.what).toEqual({ project: 7 })
    expect(changes(edit)).toEqual(['due_on "2027-01-25" > "2027-01-26"', 'starts_on "2026-12-28" > "2026-12-29"'])
  })
  test('how many of its issues lie outside then', () => {
    const rows = [both, issue('TST-2', { due_on: '2027-02-01' }), issue('TST-3', {}), issue('TST-4', { due_on: '2026-12-30' })]
    expect(outside({ starts_on: '2026-12-28', due_on: '2027-01-31' }, rows, today)).toBe(1)
    expect(outside({ starts_on: '2026-12-29', due_on: '2027-01-31' }, rows, today)).toBe(2)
    expect(outside({ starts_on: null, due_on: '2026-12-31' }, rows, today)).toBe(2)
  })
  test('a concurrent start or state change stops a move, and names what changed', () => {
    const mark = issue('TST-1', { due_on: '2027-01-04' })
    expect(barChanged(mark, { ...mark, starts_on: '2027-01-02' })).toBe('Somebody else changed the dates of TST-1 meanwhile, so nothing was moved.')
    // An agent begins working on it while it has no planned start: its bar now starts today.
    expect(barChanged(mark, { ...mark, began_at: noon(today) })).toBe('Somebody else changed the dates of TST-1 meanwhile, so nothing was moved.')
    const begun = issue('TST-1', { began_at: noon('2026-12-21'), due_on: '2026-12-28' })
    expect(barChanged(begun, { ...begun, began_at: noon('2026-12-25') })).toBe('Somebody else changed the dates of TST-1 meanwhile, so nothing was moved.')
    expect(barChanged(begun, { ...begun, began_at: noon('2026-12-21') + 60_000 })).toBeNull()
    // With a planned start already there, when somebody began does not change the bar.
    expect(barChanged(both, { ...both, began_at: noon(today) })).toBeNull()
    const donePlanned = issue('TST-1', { starts_on: '2026-12-14', finished_at: noon('2026-12-20'), status_kind: 'done' })
    expect(barChanged(donePlanned, { ...donePlanned, finished_at: noon('2026-12-22') })).toBe('Somebody else changed the dates of TST-1 meanwhile, so nothing was moved.')
    expect(barChanged(both, both, new Set())).toBe('TST-1 isn’t in sight any more, so nothing was moved.')
    // Projects: finished, canceled, gone, or dates changed.
    const one = project(7, { starts_on: '2026-12-28', due_on: '2027-01-25', state: 'started' })
    expect(barChanged(one, one)).toBeNull()
    expect(barChanged(one, { ...one, goal: 'Updated' })).toBeNull()
    expect(barChanged(one, { ...one, state: 'completed' })).toBe('Project 7 was finished meanwhile, so nothing was moved.')
    expect(barChanged(one, { ...one, state: 'canceled' })).toBe('Project 7 was canceled meanwhile, so nothing was moved.')
    expect(barChanged(one, undefined)).toBe('Project 7 isn’t here any more, so nothing was moved.')
    expect(barChanged(one, { ...one, due_on: '2027-01-30' })).toBe('Somebody else changed the dates of Project 7 meanwhile, so nothing was moved.')
    expect(barChanged(one, { ...one, state: 'completed', due_on: '2027-01-30' })).toBe('Project 7 was finished meanwhile and somebody else changed the dates of Project 7 meanwhile, so nothing was moved.')
    // One that was already finished before can still be moved.
    const finished = { ...one, state: 'completed' }
    expect(barChanged(finished, finished)).toBeNull()
  })
})

test('the days in words', () => {
  expect(spanSaid('2027-01-14', '2027-01-18', today)).toBe('January 14 to 18')
  expect(spanSaid('2026-12-28', '2027-01-04', today)).toBe('December 28 to January 4')
  expect(spanSaid('2027-01-14', '2027-01-14', today)).toBe('January 14')
  expect(spanSaid('2025-01-14', '2025-01-18', today)).toBe('January 14, 2025 to January 18, 2025')
})
