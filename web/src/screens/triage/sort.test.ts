import { expect, test } from 'vitest'
import type { InTriage } from './made-of.ts'
import { awayDays, awaySays, comesBack, countTriage, isGone, missing, nextOf, onDay, sortTriage, wantsSays } from './sort.ts'

const issue = (n: number, more: Partial<InTriage> = {}): InTriage => ({
  id: `TST-${String(n)}`, title: 'Something', type: null, project: null, labels: [], priority: 0, owners: [], outside: false,
  created_at: n, description: '', estimate: null, created_by: 'agent-a', creator_is_person: false, done_means: [], found_at: null, away: null, suggestions: [], links: [], ...more,
})
const ids = (all: readonly InTriage[]) => all.map(({ id }) => id)

test('the newest stand first, those from outside by themselves, and those put away by the day they come back', () => {
  const { found, outside, away } = sortTriage([
    issue(1), issue(3), issue(2, { outside: true }), issue(4, { away: { until: null } }),
    issue(5, { away: { until: '2027-01-08' } }), issue(6, { away: { until: '2026-12-30' }, outside: true }),
  ])
  expect(ids(found)).toEqual(['TST-3', 'TST-1'])
  expect(ids(outside)).toEqual(['TST-2'])
  expect(ids(away)).toEqual(['TST-6', 'TST-5', 'TST-4'])
})

test('two of the same moment stand by their number, the higher one first', () => {
  const { found } = sortTriage([issue(9, { created_at: 7 }), issue(10, { created_at: 7 })])
  expect(ids(found)).toEqual(['TST-10', 'TST-9'])
})

test('after one comes the one below, at the end the one above, and after the last nothing', () => {
  expect(nextOf(['a', 'b', 'c'], 'a')).toBe('b')
  expect(nextOf(['a', 'b', 'c'], 'c')).toBe('b')
  expect(nextOf(['a'], 'a')).toBeNull()
  expect(nextOf(['a'], 'gone')).toBeNull()
})

test('an answer on its way takes the issue away, and a no brings it back', () => {
  const answer = { take: { to: 'To do' } }
  expect(isGone(undefined)).toBe(false)
  expect(isGone({ answer })).toBe(true)
  expect(isGone({ answer, refused: 'No.' })).toBe(false)
})

test('the number is that of the page: without what is put away or answered, and with what came back', () => {
  const all = [issue(1), issue(2), issue(3, { outside: true }), issue(4, { away: { until: null } })]
  const answer = { take: { to: 'To do' } }
  expect(countTriage(all, {})).toBe(3)
  expect(countTriage(all, { 'TST-1': { answer }, 'TST-2': { answer, refused: 'No.' } })).toBe(2)
})

test('what is missing is named, each by itself and all at once, in the order of the page', () => {
  const all = ['done_means', 'estimate', 'priority', 'project', 'type'] as const
  expect(missing(issue(1), all)).toEqual(['type', 'project', 'priority', 'estimate', 'done_means'])
  expect(missing(issue(1, { type: 'bug', project: 2, priority: 3, estimate: 1 }), all)).toEqual(['done_means'])
  expect(missing(issue(1), [])).toEqual([])
  expect(wantsSays('To do', ['priority'])).toBe('Before it goes to To do, this team wants a priority.')
  expect(wantsSays('To do', ['type', 'project', 'done_means'])).toBe('Before it goes to To do, this team wants a type, a project and a requirement under “Done means”.')
})

test('the day on which one comes back is said as one says it', () => {
  const today = '2026-12-28' // a Monday
  expect(onDay('2026-12-29', today)).toBe('tomorrow')
  expect(onDay('2027-01-03', today)).toBe('on Sunday')
  // A week from now it would be the same weekday as today.
  expect(onDay('2027-01-04', today)).toBe('on January 4')
  expect(onDay('2027-10-04', today)).toBe('on October 4, 2027')
  // It is about to come back.
  expect(onDay('2026-12-28', today)).toBe('today')
  expect(comesBack('2026-12-29', today)).toBe('comes back tomorrow')
  expect(comesBack(null, today)).toBe('until somebody writes')
})

test('the days to put one away until are named, and none stands there twice', () => {
  const of = (today: string) => awayDays(today).map(({ name, day }) => `${name} ${day}`)
  // A Wednesday.
  expect(of('2026-12-16')).toEqual(['Tomorrow 2026-12-17', 'On Monday 2026-12-21', 'In a month 2027-01-16'])
  // On a Monday it is the next one.
  expect(of('2026-12-28')).toEqual(['Tomorrow 2026-12-29', 'On Monday 2027-01-04', 'In a month 2027-01-28'])
  // On a Sunday tomorrow is Monday.
  expect(of('2027-01-31')).toEqual(['Tomorrow 2027-02-01', 'In a month 2027-02-28'])
})

test('“Put away” says how many, and when the first of them comes back', () => {
  const today = '2026-12-28'
  const away = (...days: (string | null)[]) => days.map((until, i) => issue(i + 1, { away: { until } }))
  expect(awaySays(away('2026-12-30', null), today)).toBe('2, the next comes back on Wednesday')
  expect(awaySays(away('2026-12-30'), today)).toBe('1, comes back on Wednesday')
  expect(awaySays(away(null), today)).toBe('1, until somebody writes')
  expect(awaySays(away(null, null), today)).toBe('2, each until somebody writes')
})
