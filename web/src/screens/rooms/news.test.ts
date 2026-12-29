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
  expect(newsOf(before, before)).toBeNull()
  expect(newsOf(before, room(said(5, 'agent-a'), said(6, 'agent-b')))).toBe('agent-b wrote something')
  expect(newsOf(before, room(said(5, 'agent-a'), said(6, 'agent-b'), said(7, 'agent-b'), said(8, 'agent-c')))).toBe('agent-b wrote something. agent-c wrote something')
  // The owner's own, and older ones that came in above.
  expect(newsOf(before, room(said(5, 'agent-a'), said(6, 'owner')))).toBeNull()
  expect(newsOf(before, room(said(1, 'agent-c'), said(5, 'agent-a')))).toBeNull()
  // An answer, although its talk is older.
  expect(newsOf(before, room(said(5, 'agent-a'), said(6, 'agent-b', { answers: { message: 5 } })))).toBe('agent-b wrote something')
})

test('settled, and open again', () => {
  const [open, settled] = [room(said(1, 'agent-a')), room(said(1, 'agent-a', { settled: ['agent-a', 2] }))]
  expect(newsOf(open, settled)).toBe('agent-a settled a talk')
  expect(newsOf(open, room(said(1, 'agent-a', { settled: ['owner', 2] })))).toBe('You settled a talk')
  expect(newsOf(settled, open)).toBe('A talk is open again')
})
