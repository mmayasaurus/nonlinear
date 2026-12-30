import { describe, expect, it } from 'vitest'
import type { ChangedSince } from '../../wire/ChangedSince.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import { goesBack, movedOn, whatStays } from './taken-back.ts'

const now = new Date(2026, 11, 29, 14, 55).getTime()
let event = 0
const line = (what: string, before: string | null, after: string | null, issue = 'TST-14'): HistoryLine => ({
  event: ++event, step: null, at: now, by: 'agent-a', issue, what, before, after, together: 0, can_undo: true, undone: false, undone_by: null, why_not: null, outside: false, imported: false, by_person: false,
})
const said = (...given: Parameters<typeof line>) => {
  const { what, now: is, then } = goesBack(line(...given), '2026-12-29')
  return `${what}: ${is.words} > ${then.words}`
}

describe('what goes back', () => {
  it.each([
    ['The label “Database”: Added > Off again', 'issue.label', null, 'Database'],
    ['The labels “One, Two”: Taken off > On again', 'issue.label', 'One, Two', null],
    ['The day it is due: December 23 > December 28', 'issue.due_on', '2026-12-28', '2026-12-23'],
    ['The priority: Medium > High', 'issue.priority', 'High', 'Medium'],
    ['The area: Claims > Nothing', 'issue.area', null, 'Claims'],
    ['Try 200 claims: Filed > In the trash', 'issue.create', null, 'Try 200 claims'],
    ['The issue: In the trash > Out again', 'issue.trash', null, null],
    ['The description: Changed > As it was', 'issue.description', 'Old', 'New'],
    ['The description: Added > Out again', 'issue.description', null, 'New'],
    ['The goal of a project: Changed > As it was', 'project.goal', 'Old', 'New'],
    ['“Stuck”: Set > Off again', 'issue.stuck', null, 'It stops'],
  ] as const)('%s', (words, what, before, after) => {
    expect(said(what, before, after)).toBe(words)
  })
  it('says little of what nobody here has words for', () => {
    expect(said('issue.brand_new', 'a', 'b')).toBe('agent-a changed something: Done > Undone')
  })
  it('knows the mark of a priority', () => {
    const { now: is, then } = goesBack(line('issue.priority', 'High', 'Medium'), '2026-12-29')
    expect([is.priority, then.priority]).toEqual([3, 2])
  })
})

describe('what somebody has changed since', () => {
  const changed: ChangedSince = { what: 'TST-14', field: 'priority', called: 'priority', now: 'Medium', back: 'Urgent', by: 'owner', at: now - 5 * 60_000, also: null }
  const of = (set: string | null, more: Partial<ChangedSince> = {}) => movedOn({ event: 1, issue: 'TST-14', set, changed: { ...changed, ...more } }, 'agent-a', now)
  it('names both values, and who set them', () => {
    expect(of('High')).toEqual({ what: 'The priority', said: 'agent-a set High. You set Medium at 2:50 PM.', keep: 'Keep Medium', back: 'Put back Urgent' })
  })
  it('names no value that is a whole text, or none', () => {
    const long = 'A sentence that is far too long for a button.'
    expect(of(long, { now: long, back: null, by: 'agent-b', also: 'agent-c would lose it.' })).toEqual({
      what: 'The priority', said: 'agent-a changed it. agent-b changed it at 2:50 PM. agent-c would lose it.', keep: 'Keep it', back: 'Put it back',
    })
    expect(of('High', { by: null, at: null }).said).toBe('agent-a set High.')
  })
})

it('what stays is one line for each issue and deed', () => {
  const why = 'Others went on from there.'
  const all = whatStays([
    [line('claim.start', null, null), why], [line('proof.add', null, 'One'), why], [line('proof.add', null, 'Two'), why], [line('ask.answer', null, null, 'TST-28'), why],
  ])
  expect(all.map((one) => `${one.issue ?? ''} ${one.said}`)).toEqual(['TST-14 agent-a claimed it', 'TST-14 2 lines of “Done means” were shown to work', 'TST-28 agent-a answered'])
})
