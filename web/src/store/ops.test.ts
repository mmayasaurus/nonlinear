import { expect, test } from 'vitest'
import type { Op } from '../wire/Op.ts'
import { choiceOf, moreOf, putOnto, rebase, thingsOf, writtenIn } from './ops.ts'

const from = { '*': 'agent', bug: 'agent', chore: 'checks' }

test('of the rules for proof only the type that somebody picked goes onto what is there now', () => {
  const change = { field: 'proof_rules', from, to: { ...from, chore: 'owner' } } as const
  const now = { '*': 'agent', bug: 'checks', chore: 'checks', docs: 'checks' }
  expect(putOnto(change, now)).toEqual({ ...now, chore: 'owner' })
  expect(rebase(change, now)).toEqual({ field: 'proof_rules', from: now, to: { ...now, chore: 'owner' } })
  // Somebody else changed the same type: the one that was picked here counts.
  expect(putOnto(change, { ...now, chore: 'agent' })).toEqual({ ...now, chore: 'owner' })
})

test('only the cycle settings picked here replace the ones from another window', () => {
  const from = { weeks: 2, weekday: 1, ahead: 2, carry: true }
  const change = { field: 'cycles', from, to: { ...from, ahead: 3 } } as const
  const now = { ...from, weeks: 1, carry: false }
  expect(putOnto(change, now)).toEqual({ ...now, ahead: 3 })
  expect(rebase(change, now).to).toEqual({ ...now, ahead: 3 })
  expect(putOnto({ ...change, to: null }, now)).toBeNull()
  expect(putOnto(change, null)).toEqual(change.to)
})

test('any other change wants what it wanted, whatever is there now', () => {
  expect(putOnto({ field: 'name', from: 'Old', to: 'New' }, 'Another')).toBe('New')
  expect(putOnto({ field: 'repos', from: ['a/b'], to: [] }, ['a/b', 'c/d'])).toEqual([])
})

test('moving, answering, settling and trashing the same note wait for each other', () => {
  const at = { issue: 'TST-1', folder: '1', path: 'a.rs', side: 'now' as const, from: 1, to: 1, quote: { lines: 'a', above: '', below: '' } }
  const moves: Op[] = [
    { owner: { place_note: { note: 4, at } } },
    { answer_note: { note: 4, text: 'Done', did: false, change_ref: null } },
    { owner: { settle_note: { note: 4, settled: true } } },
  ]
  const trash = thingsOf({ owner: { trash: [{ kind: 'note', id: '4' }] } })
  expect(trash).toHaveLength(1)
  for (const op of moves) {
    expect(moreOf(op)).toBe('notes')
    expect(thingsOf(op)).toEqual(trash)
  }
  expect(moreOf({ add_note: { pin: { lines: at }, body: 'Look here', for_who: null, picture: null } })).toBe('notes')
  expect(thingsOf({ owner: { settle_note: { note: 5, settled: true } } })).not.toEqual(trash)
})

test('a grouping choice refreshes preferences and never makes drafts of the fingerprints', () => {
  const answer = (other: string, same: boolean): Op => ({ window: { same_tool: { pair: { one: 'a', other, same: null }, same } } })
  const op = answer('b', true)
  expect(writtenIn(op)).toEqual([])
  expect(moreOf(op)).toBe('prefs')
  expect(choiceOf(op)).toBe(choiceOf(answer('b', false)))
  expect(choiceOf(op)).not.toBe(choiceOf(answer('c', true)))
})

test('an issue ID prefix counts as written only if it isn’t the one made from the name', () => {
  const texts = (prefix: string) => writtenIn({ owner: { add_team: { name: 'Recipe book', prefix } } }).map(({ text }) => text)
  expect(texts('REC')).toEqual(['Recipe book'])
  expect(texts('COOK').sort()).toEqual(['COOK', 'Recipe book'])
})

test('two windows can change the review count and the list for the same project', () => {
  const rule = { project: 1, on: true, count: 1, take_next: true, order: [{ agent: 1 }] }
  const from = { rules: [rule] }
  const now = { rules: [{ ...rule, order: [...rule.order, { agent: 2 }] }] }
  const change = { field: 'reviewers' as const, from, to: { rules: [{ ...rule, count: 2 }] } }
  expect(rebase(change, now).to).toEqual({ rules: [{ ...now.rules[0], count: 2 }] })
  // An exception of one window never takes that of the other along.
  const docs = { project: null, type: 'docs', count: 0 }
  const bugs = { project: 1, type: 'bug', count: 2 }
  const none = { field: 'reviewers' as const, from, to: { ...from, numbers: [docs] } }
  const project = { project: 1, type: null, count: 2 }
  const numbered = { ...none, from: { rules: [] }, to: { rules: [], numbers: [project] } }
  expect(rebase(numbered, now).to).toEqual({ rules: [{ ...now.rules[0], count: 2 }] })
  expect(rebase(none, { ...from, numbers: [bugs] }).to).toEqual({ ...from, numbers: [bugs, docs] })
  expect(rebase({ ...none, from: none.to, to: from }, { ...from, numbers: [docs, bugs] }).to).toEqual({ ...from, numbers: [bugs] })
})
