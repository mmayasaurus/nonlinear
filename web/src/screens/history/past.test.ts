import { describe, expect, test } from 'vitest'
import { isLong, isOf, pastInWords, whyNotUndone, type PastLine } from './past.ts'

const line = (what: string, more: Partial<PastLine> = {}): PastLine => ({
  event: 1, at: 0, by: 'agent-a', issue: 'TST-14', what, before: null, after: null, can_undo: false, outside: false, ...more,
})
const says = (what: string, more?: Partial<PastLine>) => pastInWords(line(what, more))

describe('what happened, in words', () => {
  test('says who did it', () => {
    expect(says('issue.priority')).toBe('agent-a changed the priority')
    expect(says('issue.priority', { by: 'owner' })).toBe('You changed the priority')
    expect(says('claim.end')).toBe('agent-a let it go')
    expect(says('claim.end', { by: 'system' })).toBe('Nonlinear ended the claim')
    expect(says('claim.end', { by: 'owner' })).toBe('You ended the claim')
  })

  test('tells what came from what went', () => {
    expect(says('issue.labels', { after: 'Database' })).toBe('agent-a added a label')
    expect(says('issue.labels', { before: 'Database' })).toBe('agent-a took off a label')
    expect(says('issue.labels', { after: 'Database, Small' })).toBe('agent-a added labels')
    expect(says('issue.labels', { before: 'Small', after: 'Database' })).toBe('agent-a changed the labels')
    expect(says('issue.flagged', { after: 'Flagged' })).toBe('agent-a flagged it')
    expect(says('issue.flagged', { before: 'Flagged' })).toBe('agent-a took the flag off')
  })

  test('names what isn’t an issue', () => {
    expect(says('issue.trash')).toBe('agent-a put it in the trash')
    expect(says('attachment.put_back')).toBe('agent-a took a file out of the trash')
    expect(says('label.color')).toBe('agent-a changed the color of a label')
  })

  test('says little about what it doesn’t know, and never the name of the event', () => {
    expect(says('moon.landing')).toBe('agent-a changed something')
    expect(says('issue.something_new')).toBe('agent-a changed something')
  })
})

test('Nonlinear itself is no agent', () => {
  const by = (who: string) => line('issue.status', { by: who })
  const whose = (which: 'agents' | 'you' | 'everyone') => ['owner', 'agent-a', 'system'].map((who) => isOf(which, by(who)))
  expect(whose('agents')).toEqual([false, true, false])
  expect(whose('you')).toEqual([true, false, false])
  expect(whose('everyone')).toEqual([true, true, true])
})

test('a description stands below its line, and a title in it', () => {
  expect(isLong(line('issue.description', { after: 'Short.' }))).toBe(true)
  expect(isLong(line('issue.title', { after: 'Short' }))).toBe(false)
  expect(isLong(line('issue.description', { before: 'Gone' }))).toBe(false)
})

test('why something can’t be undone is said once for all that have it, and not for what can be', () => {
  expect(whyNotUndone([line('claim.start'), line('proof.add'), line('issue.create')])).toEqual([
    'Claims, answers, checks and what was shown to work can’t be undone, because an agent went on from there.',
    'What is new can’t be undone. Put it in the trash instead.',
  ])
  expect(whyNotUndone([line('issue.priority', { can_undo: true }), line('claim.start', { undone: true })])).toEqual([])
})
