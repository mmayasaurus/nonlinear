import { expect, test } from 'vitest'
import type { AgentNow } from './made-of.ts'
import { choicesFor, givenAfter, readGiven, whoCanBeNamed, withName, writeGiven } from './naming.ts'

const agent = (id: number, name: string): AgentNow => ({ id, name, family: 'Claude', portrait: null, shift: 'free', stuck: null, waiting_on_you: false, checks: null, leads: null, finished_at: null, used_up: null })
const [a, b, c] = [agent(1, 'agent-a'), agent(2, 'agent-b'), agent(3, 'agent-c')]
const labels = ['agent-a', 'agent-b', 'agent-ab']

test('who can be named, by the kind of the room', () => {
  const keys = (room: Parameters<typeof whoCanBeNamed>[0]) => Object.values(whoCanBeNamed(room, [a, b], [b, c])).map((some) => some.map(({ key }) => key))
  expect(keys({ issue: 'TST-21' })).toEqual([['holder', 'everybody'], ['crew 1', 'crew 2'], ['crew 3']])
  expect(keys('everyone')[0]).toEqual(['everybody'])
  expect(keys({ pair: [1, 2] })).toEqual([[], [], []])
  expect(whoCanBeNamed({ issue: 'TST-21' }, [], []).special[0]?.label).toBe('Whoever has TST-21')
})

test('a name that was typed counts, and one that was pasted doesn’t', () => {
  const none = { text: '', given: [] }
  expect(givenAfter({ text: '@agent-', given: [] }, '@agent-a', true, labels)).toEqual(['agent-a'])
  expect(givenAfter(none, 'log: @agent-b said', false, labels)).toEqual([])
  // Writing on behind the pasted one doesn't make it count.
  expect(givenAfter({ text: 'log: @agent-b said', given: [] }, 'log: @agent-b said s', true, labels)).toEqual([])
  // One more letter makes it somebody else, and what is taken out of the text counts no more.
  expect(givenAfter({ text: '@agent-a', given: ['agent-a'] }, '@agent-ab', true, labels)).toEqual(['agent-ab'])
  expect(givenAfter({ text: '@agent-a @agent-b', given: ['agent-a', 'agent-b'] }, '@agent-b', true, labels)).toEqual(['agent-b'])
  // Pasting something beside a name leaves that one as it is.
  expect(givenAfter({ text: '@agent-a ', given: ['agent-a'] }, '@agent-a @agent-b', false, labels)).toEqual(['agent-a'])
  expect(readGiven(writeGiven(['agent-a', 'Everybody here']))).toEqual(['agent-a', 'Everybody here'])
  expect(readGiven('')).toEqual([])
})

test('the list for what is typed so far', () => {
  const { special, here, others } = whoCanBeNamed({ issue: 'TST-21' }, [a, b], [c])
  const all = [...special, ...here, ...others]
  const keys = (text: string, given: string[] = []) => choicesFor(text.replace('|', ''), text.indexOf('|'), all, given)?.keys
  expect(keys('@|')).toEqual(['holder', 'everybody', 'crew 1', 'crew 2', 'crew 3'])
  expect(keys('@agent|')).toEqual(['crew 1', 'crew 2', 'crew 3'])
  expect(keys('@who|')).toEqual(['holder'])
  expect(keys('@agent-a look with @|', ['agent-a'])).toEqual(['holder', 'everybody', 'crew 2', 'crew 3'])
  // It stands in the text but names nobody, so it can still be named.
  expect(keys('@agent-a look with @|')).toContain('crew 1')
  // The one that is just typed out stays until it is taken.
  expect(keys('@agent-a|', ['agent-a'])).toEqual(['crew 1'])
  expect(keys('@agent-a |', ['agent-a'])).toBeUndefined()
  expect(keys('nobody|')).toBeUndefined()
})

test('a name takes the place of what was typed', () => {
  expect(withName('look @ag', 5, 8, 'agent-a')).toEqual({ text: 'look @agent-a ', caret: 14 })
  expect(withName('look @ag please', 5, 8, 'agent-a')).toEqual({ text: 'look @agent-a please', caret: 14 })
})
