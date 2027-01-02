import { expect, test } from 'vitest'
import type { UpdateDraft } from '../planning/made-of.ts'
import { afterDraft, beginAnew, expectingSent, otherDraft, sentDone } from './anew.ts'

const draft = (text: string, health: UpdateDraft['health'] = 'on_track', drafted_by = 'agent-a'): UpdateDraft => ({
  id: 1, health, text, drafted_by, at: 1, done_since: [],
})

test('one’s own save is expected once; the same words from somebody else after that are a change', () => {
  const first = draft('First')
  const mine = draft('Mine', 'on_track', 'owner')
  const other = draft('Other', 'at_risk', 'agent-a')
  const restored = draft('Mine', 'on_track', 'agent-a')

  let state = beginAnew(first)
  state = expectingSent(state, { health: 'on_track', text: 'Mine' })
  state = afterDraft(state, mine)
  state = sentDone(state, true)
  expect(state.changes).toBe(0)
  expect(state.before).toBeNull()

  state = afterDraft(state, other)
  expect(state.changes).toBe(1)
  expect(state.before).toEqual(mine)

  state = afterDraft(state, restored)
  expect(state.changes).toBe(2)
  expect(state.before).toEqual(mine)
})

test('the same draft applied twice doesn’t count as a second change', () => {
  const first = draft('First')
  const other = draft('Other')
  const after = afterDraft(beginAnew(first), other)
  expect(after.changes).toBe(1)
  expect(afterDraft(after, other)).toBe(after)
})

test('a save that failed, or matched what was already there, doesn’t hide a later change', () => {
  const first = draft('First')
  const same = draft('First', 'on_track', 'owner')
  const other = draft('Other')

  let failed = expectingSent(beginAnew(first), { health: 'on_track', text: 'Mine' })
  failed = sentDone(failed, false)
  failed = afterDraft(failed, draft('Mine'))
  expect(failed.changes).toBe(1)

  let unchanged = expectingSent(beginAnew(first), { health: 'on_track', text: 'First' })
  unchanged = afterDraft(unchanged, same)
  unchanged = sentDone(unchanged, true)
  unchanged = afterDraft(unchanged, other)
  unchanged = afterDraft(unchanged, first)
  expect(unchanged.changes).toBe(2)
})

test('publishing expects no draft once, while somebody else clearing the draft is a change', () => {
  const first = draft('First')

  let published = expectingSent(beginAnew(first), null)
  published = afterDraft(published, null)
  published = sentDone(published, true)
  expect(published.changes).toBe(0)

  const clearedByOther = afterDraft(beginAnew(first), null)
  expect(clearedByOther.changes).toBe(1)
})

test('an external draft that arrives after a save settled drops the stale expectation', () => {
  const first = draft('First')
  let state = expectingSent(beginAnew(first), { health: 'on_track', text: 'Mine' })
  state = sentDone(state, true)
  state = afterDraft(state, draft('Other'))
  expect(state.changes).toBe(1)
  state = afterDraft(state, draft('Mine'))
  expect(state.changes).toBe(2)
})

test('looking at another author’s draft isn’t told as a change, but a press right then was meant for the one before', () => {
  const state = otherDraft(beginAnew(draft('First')), draft('Mine', 'at_risk', 'owner'))
  expect(state).toMatchObject({ before: null, sent: null, changes: 1 })
})
