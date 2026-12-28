import { expect, test } from 'vitest'
import { PAUSE } from './hanging.ts'
import { changedByOthers, isUnseen, type Came } from './seen.ts'

const columns = ['todo', 'progress', 'review', 'check']
/** The focus came to a line of To do at 1,000, from another line of it. */
const came: Came = { key: 'B', at: 1_000, from: 'todo', to: 'todo' }
const change = (at: number, ...lists: string[]) => ({ at, lists })

test('a line that the focus came to a moment ago, in a list that somebody else changed just before, isn’t seen yet', () => {
  expect(isUnseen(1_050, came, [change(900, 'todo')], columns)).toBe(true)
  expect(isUnseen(1_000 + PAUSE - 1, came, [change(1_000 - PAUSE + 1, 'todo')], columns)).toBe(true)
})

test('whoever has had the focus on a line for a pause has seen it, whatever changed', () => {
  expect(isUnseen(1_000 + PAUSE, came, [change(900, 'todo')], columns)).toBe(false)
  expect(isUnseen(1_000 + PAUSE, came, [change(1_390, 'todo')], columns)).toBe(false)
  expect(isUnseen(9_000, came, [change(8_990, 'todo')], columns)).toBe(false)
})

test('a change that is a pause old when the focus comes was there to be seen', () => {
  expect(isUnseen(1_050, came, [change(1_000 - PAUSE, 'todo')], columns)).toBe(false)
  expect(isUnseen(1_050, came, [], columns)).toBe(false)
})

test('a change since the focus came counts as one just before it', () => {
  expect(isUnseen(1_300, came, [change(1_250, 'todo')], columns)).toBe(true)
})

test('nothing is known of a line that no focus came to, and one that was pressed is seen', () => {
  expect(isUnseen(1_050, null, [change(1_000, 'todo')], columns)).toBe(false)
  expect(isUnseen(1_050, { ...came, at: -Infinity }, [change(1_000, 'todo')], columns)).toBe(false)
})

test('only the lists count that the way is about: the one that the focus left, the one that it came to, and those between', () => {
  const across: Came = { key: 'K', at: 1_000, from: 'todo', to: 'review' }
  for (const list of ['todo', 'progress', 'review']) expect(isUnseen(1_050, across, [change(950, list)], columns)).toBe(true)
  expect(isUnseen(1_050, across, [change(950, 'check')], columns)).toBe(false)
  // The other way round too.
  expect(isUnseen(1_050, { ...across, from: 'review', to: 'todo' }, [change(950, 'progress')], columns)).toBe(true)
  // Within one list, the others say nothing about where an arrow leads.
  for (const list of ['progress', 'review', 'check']) expect(isUnseen(1_050, came, [change(950, list)], columns)).toBe(false)
  expect(isUnseen(1_050, came, [change(950, 'progress', 'todo')], columns)).toBe(true)
})

test('a list that went as a whole may have stood between two others, so it counts for a way from one to another', () => {
  const across: Came = { key: 'K', at: 1_000, from: 'todo', to: 'review' }
  expect(isUnseen(1_050, across, [change(950, 'backlog')], columns)).toBe(true)
  // Not within one list.
  expect(isUnseen(1_050, came, [change(950, 'backlog')], columns)).toBe(false)
})

test('whoever comes from outside the lists could have come to any of them, so every list counts', () => {
  const into: Came = { key: 'K', at: 1_000, from: null, to: 'progress' }
  for (const list of [...columns, 'backlog']) expect(isUnseen(1_050, into, [change(950, list)], columns)).toBe(true)
  expect(isUnseen(1_050, into, [], columns)).toBe(false)
})

const nobody = () => false
const lists = (...all: [string, string][]) => all.map(([id, keys]) => ({ id, keys: keys.split('') }))

test('a list is changed if a line came to it, went from it, or stands at another place in it', () => {
  const before = lists(['todo', 'ABC'], ['review', 'XY'], ['check', 'Q'])
  expect(changedByOthers(before, before, nobody)).toEqual([])
  expect(changedByOthers(before, lists(['todo', 'ABC'], ['review', 'XY'], ['check', 'Q']), nobody)).toEqual([])
  // One went, one came, one went from one to another.
  expect(changedByOthers(before, lists(['todo', 'AC'], ['review', 'XY'], ['check', 'Q']), nobody)).toEqual(['todo'])
  expect(changedByOthers(before, lists(['todo', 'ABC'], ['review', 'XNY'], ['check', 'Q']), nobody)).toEqual(['review'])
  expect(changedByOthers(before, lists(['todo', 'AC'], ['review', 'XY'], ['check', 'BQ']), nobody)).toEqual(['todo', 'check'])
  // Another place.
  expect(changedByOthers(before, lists(['todo', 'BCA'], ['review', 'XY'], ['check', 'Q']), nobody)).toEqual(['todo'])
})

test('a list that comes or goes as a whole is changed, unless it has no line', () => {
  const before = lists(['todo', 'ABC'], ['review', 'X'])
  expect(changedByOthers(before, lists(['todo', 'ABCX']), nobody)).toEqual(['todo', 'review'])
  expect(changedByOthers(lists(['todo', 'ABCX']), before, nobody)).toEqual(['todo', 'review'])
  expect(changedByOthers(lists(['todo', 'ABC'], ['backlog', '']), lists(['todo', 'ABC']), nobody)).toEqual([])
})

test('what was changed here doesn’t count, but what somebody else changed in the same step does', () => {
  const before = lists(['todo', 'ABC'], ['review', 'XY'])
  const mine = (key: string) => key === 'B'
  // B went to the other list by hand.
  expect(changedByOthers(before, lists(['todo', 'AC'], ['review', 'XBY']), mine)).toEqual([])
  // And an agent took X away meanwhile.
  expect(changedByOthers(before, lists(['todo', 'AC'], ['review', 'BY']), mine)).toEqual(['review'])
  // B went down in its own list by hand: it is the one line that moved, and not those that it passed.
  expect(changedByOthers(before, lists(['todo', 'ACB'], ['review', 'XY']), mine)).toEqual([])
  expect(changedByOthers(lists(['todo', 'ABCDE']), lists(['todo', 'ACDBE']), mine)).toEqual([])
  expect(changedByOthers(lists(['todo', 'ACDBE']), lists(['todo', 'ABCDE']), mine)).toEqual([])
  // Of two neighbors that change places, either one can be the one that moved.
  expect(changedByOthers(lists(['todo', 'ACB']), lists(['todo', 'ABC']), mine)).toEqual([])
  expect(changedByOthers(lists(['todo', 'ACB']), lists(['todo', 'ABC']), nobody)).toEqual(['todo'])
  // An agent's line that moved is no line of one's own.
  expect(changedByOthers(lists(['todo', 'ABCDE']), lists(['todo', 'ABDEC']), mine)).toEqual(['todo'])
})

test('when a line comes or goes by hand, an agent’s move among the others still counts', () => {
  const before = lists(['todo', 'ABC'], ['review', 'XY'])
  const mine = (key: string) => key === 'B'
  expect(changedByOthers(before, lists(['todo', 'CA'], ['review', 'YBX']), mine)).toEqual(['todo', 'review'])
})

test('where lines say what they show, a line that shows something else changes its list: it may be higher now', () => {
  const shows = (...looks: string[]) => [{ id: 'todo', keys: ['A', 'B', 'C'], looks }, { id: 'review', keys: ['X'], looks: ['short'] }]
  const before = shows('short', 'short', 'short')
  expect(changedByOthers(before, shows('short', 'short', 'short'), nobody)).toEqual([])
  expect(changedByOthers(before, shows('short', 'long', 'short'), nobody)).toEqual(['todo'])
  expect(changedByOthers(before, shows('short', 'long', 'short'), (key) => key === 'B')).toEqual([])
  // It is looked up by the line, not by its place.
  const moved = [{ id: 'todo', keys: ['B', 'A', 'C'], looks: ['short', 'short', 'short'] }, { id: 'review', keys: ['X'], looks: ['short'] }]
  expect(changedByOthers(before, moved, (key) => key === 'B' || key === 'A')).toEqual([])
  // Lists that don't say it are only asked for their lines.
  expect(changedByOthers(lists(['todo', 'ABC']), [{ id: 'todo', keys: ['A', 'B', 'C'], looks: ['a', 'b', 'c'] }], nobody)).toEqual([])
})
