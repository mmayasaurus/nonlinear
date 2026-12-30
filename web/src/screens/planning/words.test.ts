import { expect, test } from 'vitest'
import type { DueBy, Facts, HealthSaid, Milestone } from './made-of.ts'
import { counted, daysLeft, dueWords, everyWords, hours, howUsual, lateSteps, lateWords, ordinal, range, stepWords, withHealth } from './words.ts'

const today = '2026-12-16'

test('a day says how sure it is', () => {
  const said = (on: string, by: DueBy) => dueWords(on, by, today)
  expect(said('2027-01-29', 'day')).toBe('January 29')
  expect(said('2027-03-31', 'month')).toBe('In March')
  expect(said('2027-03-31', 'quarter')).toBe('First quarter of 2027')
  expect(said('2027-12-31', 'quarter')).toBe('Last quarter of 2027')
  expect(said('2027-06-30', 'half')).toBe('First half of 2027')
  expect(said('2027-12-31', 'half')).toBe('Second half of 2027')
  expect(said('2027-12-31', 'year')).toBe('Some time in 2027')
  // Far away a month has its year.
  expect(said('2028-03-31', 'month')).toBe('In March 2028')
  expect(said('2028-01-29', 'day')).toBe('January 29, 2028')
  // Something that is no day says nothing.
  expect(said('soon', 'day')).toBe('')
})

const step = (more: Partial<Milestone>): Milestone => ({
  id: 1, project: 1, name: 'One', note: '', due_on: null, due_by: 'day', position: 1, all: 4, begun: 0, done: 1, finished_on: null, ...more,
})

test('a step says until when it is, when it was finished, or that its day has gone by', () => {
  const said = (more: Partial<Milestone>) => stepWords(step(more), today)
  expect(said({ due_on: '2026-12-18' })).toBe('Until Friday, December 18')
  expect(said({ due_on: '2027-01-08' })).toBe('Until January 8')
  expect(said({ due_on: '2026-12-16' })).toBe('Until today')
  expect(said({ due_on: '2027-01-31', due_by: 'month' })).toBe('In January')
  expect(said({ due_on: '2026-12-15' })).toBe('Was due yesterday')
  expect(said({ due_on: '2026-12-08' })).toBe('Was due on December 8')
  expect(said({ due_on: '2026-11-30', due_by: 'month' })).toBe('Was due in November')
  expect(said({ due_on: '2026-09-30', due_by: 'quarter' })).toBe('Was due in the third quarter of 2026')
  expect(said({})).toBe('No date')
  expect(said({ done: 4, finished_on: '2026-12-04' })).toBe('Finished on December 4')
  // If it isn't known when, it doesn't make a day up.
  expect(said({ done: 4 })).toBe('Finished')
  // A step without issues isn't finished.
  expect(said({ all: 0, done: 0, due_on: '2027-01-08' })).toBe('Until January 8')
})

test('two days in the same month name it once', () => {
  expect(range('2026-12-07', '2026-12-20', today)).toBe('December 7 to 20')
  expect(range('2026-12-21', '2027-01-03', today)).toBe('December 21 to January 3')
  expect(range('2026-12-07', '2026-12-07', today)).toBe('December 7')
  // If one of them says its year, the other does too.
  expect(range('2027-06-01', '2028-02-01', today)).toBe('June 1, 2027 to February 1, 2028')
  expect(range('2027-07-07', '2027-07-20', today)).toBe('July 7 to 20, 2027')
  expect([4, 1, 0, -2].map((n) => daysLeft(n))).toEqual(['4 days left', '1 day left', 'ends today', 'over'])
})

test('how often it moved on is a word as long as there is a short one', () => {
  expect([3, 4, 10, 11].map(ordinal)).toEqual(['third', 'fourth', 'tenth', '11th'])
  expect([21, 22, 23, 24, 111].map(ordinal)).toEqual(['21st', '22nd', '23rd', '24th', '111th'])
})

test('what is planned is held against what was really finished', () => {
  const said = (planned: number, usual: [number, number] | null) => {
    const { before, strong, more } = howUsual(planned, usual)
    return `${before} ${strong}${more && `, ${more}`}.`
  }
  expect(said(16, [9, 14])).toBe('You usually finish 9 to 14. 16 are planned, 2 more than that.')
  expect(said(12, [9, 14])).toBe('You usually finish 9 to 14. 12 are planned.')
  expect(said(1, [9, 9])).toBe('You usually finish 9. 1 is planned.')
  expect(said(0, [9, 14])).toBe('You usually finish 9 to 14. Nothing is planned yet.')
  expect(said(5, null)).toBe('How many you usually finish isn’t known yet. 5 are planned.')
})

test('what was said about projects is counted, and those of which nobody said anything are too', () => {
  const said = (health: HealthSaid['health']): HealthSaid => ({ health, by: 'owner', at: 1 })
  const of = (state: string, one: HealthSaid | null) => ({ project: { state }, said: one })
  expect(withHealth([of('started', null), of('started', said('at_risk')), of('completed', said('on_track'))])).toBe('1 at risk, 1 finished, 1 without an update')
  expect(withHealth([of('started', said('off_track')), of('started', said('on_track')), of('started', said('on_track'))])).toBe('1 off track, 2 on track')
  // One that is paused is said as that, and one that is canceled isn't named.
  expect(withHealth([of('paused', said('at_risk')), of('canceled', said('off_track')), of('paused', null)])).toBe('2 paused')
  expect(withHealth([])).toBe('')
})

test('done and added always stand in what was counted, and the others only if there is one', () => {
  const none: Facts = { from: 0, to: 0, done: [], added: [], canceled: [], sent_back: [], stuck: [], waits_for_owner: [], worked: 0 }
  expect(counted(none).map(({ what }) => what)).toEqual(['done', 'added'])
  expect(counted({ ...none, stuck: ['TST-1'], waits_for_owner: ['TST-2'] }).map(({ what }) => what)).toEqual(['done', 'added', 'stuck', 'waits for you'])
  expect(counted({ ...none, waits_for_owner: ['TST-1', 'TST-2'] }).at(-1)).toEqual({ issues: ['TST-1', 'TST-2'], what: 'wait for you' })
})

test('a step whose day has gone by says since when, and how much of it is open', () => {
  const late = { all: 16, done: 12, due_on: '2026-12-14' } as const
  expect(lateWords(step(late), today)).toBe('was due on Monday, and 4 of its 16 issues are still open.')
  expect(lateWords(step({ ...late, due_on: '2026-12-15', done: 15 }), today)).toBe('was due yesterday, and 1 of its 16 issues is still open.')
  expect(lateWords(step({ ...late, due_on: '2026-11-30', due_by: 'month' }), today)).toBe('was due in November, and 4 of its 16 issues are still open.')
  // For another day it is always the date.
  expect(lateWords(step(late), today, 'date')).toMatch(/^was due on December 14,/)
  expect(lateWords(step({ ...late, all: 0, done: 0 }), today)).toBe('was due on Monday, and no issue is in it yet.')
  const of = (more: Partial<Milestone>) => lateSteps([step(more)], today).length
  expect([of(late), of({ ...late, done: 16 }), of({ ...late, due_on: today }), of({ ...late, due_on: null })]).toEqual([1, 0, 0, 0])
})

test('how long was worked is whole hours, and nothing if nobody worked', () => {
  expect([0, 60_000, 3_600_000, 31.9 * 3_600_000].map(hours)).toEqual(['', 'Less than an hour of work', '1 hour of work', '31 hours of work'])
})

test('how often an update is asked for', () => {
  expect(everyWords({ weeks: 1, weekday: 1 })).toBe('An update is asked for every Monday.')
  expect(everyWords({ weeks: 2, weekday: 5 })).toBe('An update is asked for every second Friday.')
  expect(everyWords({ weeks: null, weekday: 1 })).toBe('No update is asked for.')
})
