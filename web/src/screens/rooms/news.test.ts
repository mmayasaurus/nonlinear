import { expect, test } from 'vitest'
import type { SaidView } from './made-of.ts'
import { newsOf } from './news.ts'
import { talksOf } from './words.ts'

const said = (id: number, by: string, more: Partial<SaidView> = {}): SaidView => ({
  id: { message: id }, by, at: id, text: '', outside: false, answers: null, names: [], files: [], became: [], settled: null, opened_again: null, ...more,
})
const room = (...all: SaidView[]) => talksOf(all.map((one) => ({ said: one })))

test('only what others did, and only what is new', () => {
  const before = room(said(5, 'agent-a'))
  expect(newsOf(before, before)).toEqual([])
  expect(newsOf(before, room(said(5, 'agent-a'), said(6, 'agent-b')))).toEqual(['agent-b sent a message'])
  expect(newsOf(before, room(said(5, 'agent-a'), said(6, 'agent-b'), said(7, 'agent-b'), said(8, 'agent-c')))).toEqual(['agent-b sent a message', 'agent-c sent a message'])
  // The owner's own, and older ones that came in above.
  expect(newsOf(before, room(said(5, 'agent-a'), said(6, 'owner')))).toEqual([])
  expect(newsOf(before, room(said(1, 'agent-c'), said(5, 'agent-a')))).toEqual([])
  // Whoever is outside isn't the owner, whatever they call themselves.
  expect(newsOf(before, room(said(5, 'agent-a'), said(6, 'owner', { outside: true })))).toEqual(['Someone outside sent a message'])
  // An answer, although its talk is older.
  expect(newsOf(before, room(said(5, 'agent-a'), said(6, 'agent-b', { answers: { message: 5 } })))).toEqual(['agent-b sent a message'])
})

test('settled, and open again', () => {
  const [open, settled] = [room(said(1, 'agent-a')), room(said(1, 'agent-a', { settled: ['agent-a', 2] }))]
  expect(newsOf(open, settled)).toEqual(['agent-a resolved a conversation'])
  expect(newsOf(open, room(said(1, 'agent-a', { settled: ['owner', 2] })))).toEqual(['You resolved a conversation'])
  expect(newsOf(settled, open)).toEqual(['A conversation reopened'])
})
