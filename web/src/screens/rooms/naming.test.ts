import { afterEach, expect, test, vi } from 'vitest'
import type { AgentNow } from './made-of.ts'
import { choicesFor, firstOf, givenAfter, piecesWritten, placeOf, readGiven, resolveGiven, takenAfter, whoCanBeNamed, withName, writeGiven, writtenOf, type Mention } from './naming.ts'

afterEach(() => {
  vi.restoreAllMocks()
})

const agent = (id: number, name: string): AgentNow => ({ id, name, family: 'Claude', portrait: null, shift: 'free', stuck: null, waiting_on_you: false, checks: null, leads: null, finished_at: null, used_up: null })
const [a, b, c, ab] = [agent(1, 'agent-a'), agent(2, 'agent-b'), agent(3, 'agent-c'), agent(4, 'agent-ab')]
const canBasic = [...whoCanBeNamed('everyone', [a, b, ab], []).special, ...whoCanBeNamed('everyone', [a, b, ab], []).here]

test('who can be named, by the kind of the room', () => {
  const keys = (room: Parameters<typeof whoCanBeNamed>[0]) => Object.values(whoCanBeNamed(room, [a, b], [b, c])).map((some) => some.map(({ key }) => key))
  expect(keys({ issue: 'TST-21' })).toEqual([['holder', 'everybody'], ['crew 1', 'crew 2'], ['crew 3']])
  expect(keys('everyone')[0]).toEqual(['everybody'])
  expect(keys({ pair: [1, 2] })).toEqual([[], [], []])
  expect(whoCanBeNamed({ issue: 'TST-21' }, [], []).special[0]?.label).toBe('Whoever has TST-21')
})

test('a name that was typed counts, and one that was pasted doesn’t', () => {
  const none = { text: '', given: [] as Mention[] }
  expect(givenAfter({ text: '@agent-', given: [] }, '@agent-a', true, canBasic)).toEqual([{ at: 0, key: 'crew 1' }])
  expect(givenAfter(none, 'log: @agent-b said', false, canBasic)).toEqual([])
  // Writing on behind the pasted one doesn't make it count.
  expect(givenAfter({ text: 'log: @agent-b said', given: [] }, 'log: @agent-b said s', true, canBasic)).toEqual([])
  // One more letter makes it somebody else, and what is taken out of the text counts no more.
  expect(givenAfter({ text: '@agent-a', given: [{ at: 0, key: 'crew 1' }] }, '@agent-ab', true, canBasic)).toEqual([{ at: 0, key: 'crew 4' }])
  expect(givenAfter({ text: '@agent-a @agent-b', given: [{ at: 0, key: 'crew 1' }, { at: 9, key: 'crew 2' }] }, '@agent-b', true, canBasic)).toEqual([{ at: 0, key: 'crew 2' }])
  // Pasting something beside a name leaves that one as it is.
  expect(givenAfter({ text: '@agent-a ', given: [{ at: 0, key: 'crew 1' }] }, '@agent-a @agent-b', false, canBasic)).toEqual([{ at: 0, key: 'crew 1' }])
  const kept = writeGiven('@agent-a @Everybody here', [{ at: 0, key: 'crew 1' }, { at: 9, key: 'everybody' }])
  expect(resolveGiven('@agent-a @Everybody here', readGiven(kept), canBasic)).toEqual([{ at: 0, key: 'crew 1' }, { at: 9, key: 'everybody' }])
  expect(readGiven('')).toEqual([])
})

test('each place in the text counts by itself, also when the same name was pasted before', () => {
  // Pasted @agent-b first, then typed @agent-b letter-by-letter after it.
  const text = 'log: @agent-b said @agent-b'
  const given = givenAfter({ text: 'log: @agent-b said @agent-', given: [] }, text, true, canBasic, text.length)
  expect(given).toEqual([{ at: 19, key: 'crew 2' }])
  const written = writtenOf(text, given, canBasic)
  expect(written.chosen.map(({ key }) => key)).toEqual(['crew 2'])
  // Only the typed occurrence stands out; the pasted one stays plain text.
  expect(written.pieces).toEqual([
    { is: 'text', text: 'log: @agent-b said ' },
    { is: 'name', text: '@agent-b', name: 'agent-b' },
  ])
  // Typing @agent-b before a pasted @agent-b marks only the typed one.
  const beforePasted = givenAfter({ text: '@agent- @agent-b', given: [] }, '@agent-b @agent-b', true, canBasic, 8)
  expect(beforePasted).toEqual([{ at: 0, key: 'crew 2' }])
  // Deleting the typed one doesn't turn the pasted one into a chosen mention.
  const afterDelete = givenAfter({ text: 'a @agent-b @agent-b', given: [{ at: 2, key: 'crew 2' }] }, 'a @agent-b', true, canBasic, 2)
  expect(afterDelete).toEqual([])
  // Deleting the pasted one keeps the typed one that stood behind it.
  const keptSecond = givenAfter({ text: 'a @agent-b @agent-b', given: [{ at: 11, key: 'crew 2' }] }, 'a @agent-b', true, canBasic, 2)
  expect(keptSecond).toEqual([{ at: 2, key: 'crew 2' }])
})

test('whoever is chosen is kept by identity, also when an agent is called “Everybody here” or “Whoever has TST-21”', () => {
  const twin = agent(5, 'Everybody here')
  const sameHolder = agent(6, 'Whoever has TST-21')
  const { special, here } = whoCanBeNamed({ issue: 'TST-21' }, [twin, sameHolder, a], [])
  const all = [...special, ...here]
  const [holder, everybody] = special
  const [agentTwin, agentHolder] = here
  if (!holder || !everybody || !agentTwin || !agentHolder) throw new Error('missing choices')

  // Choosing the agent named "Everybody here" chooses only that agent, never everybody.
  const pickedAgent = takenAfter({ text: '@ev', given: [] }, 0, 3, agentTwin, all)
  expect(pickedAgent.text).toBe('@Everybody here ')
  expect(pickedAgent.given).toEqual([{ at: 0, key: 'crew 5' }])
  expect(writtenOf(pickedAgent.text, pickedAgent.given, all).chosen.map(({ name }) => name)).toEqual([{ crew: 5 }])
  // Special "everybody" is still offered after picking the agent with the same label.
  expect(choicesFor(`${pickedAgent.text}@`, pickedAgent.text.length + 1, all, pickedAgent.given)?.keys).toContain('everybody')
  expect(choicesFor(`${pickedAgent.text}@`, pickedAgent.text.length + 1, all, pickedAgent.given)?.keys).not.toContain('crew 5')

  // Choosing special "everybody" chooses only everybody, never the agent with the same label.
  const pickedAll = takenAfter({ text: '@ev', given: [] }, 0, 3, everybody, all)
  expect(pickedAll.given).toEqual([{ at: 0, key: 'everybody' }])
  expect(writtenOf(pickedAll.text, pickedAll.given, all).chosen.map(({ name }) => name)).toEqual(['everybody'])
  // Writing on keeps the chosen special identity.
  const afterTyping = givenAfter({ text: pickedAll.text, given: pickedAll.given }, `${pickedAll.text}hi`, true, all, pickedAll.text.length + 2)
  expect(afterTyping).toEqual([{ at: 0, key: 'everybody' }])

  // Same for an agent named "Whoever has TST-21" vs the holder special recipient.
  const pickedAgentHolder = takenAfter({ text: '@who', given: [] }, 0, 4, agentHolder, all)
  expect(writtenOf(pickedAgentHolder.text, pickedAgentHolder.given, all).chosen.map(({ name }) => name)).toEqual([{ crew: 6 }])
  const pickedSpecialHolder = takenAfter({ text: '@who', given: [] }, 0, 4, holder, all)
  expect(writtenOf(pickedSpecialHolder.text, pickedSpecialHolder.given, all).chosen.map(({ name }) => name)).toEqual(['holder'])

  // Typing "@Everybody here" out by hand selects the agent alone, never broadcasting to everybody.
  const typedTwin = givenAfter({ text: '@Everybody her', given: [] }, '@Everybody here', true, all, 15)
  expect(typedTwin).toEqual([{ at: 0, key: 'crew 5' }])
  expect(firstOf(choicesFor('@Everybody here', 15, all, [])?.keys ?? [], 'Everybody here', all)).toBe('crew 5')
})

test('sending the beginning of a draft leaves mentions written after it in place', () => {
  const full = '@agent-a hi @agent-b'
  const draft = writeGiven(full, [{ at: 0, key: 'crew 1' }, { at: 12, key: 'crew 2' }])
  // After `putAway` removes '@agent-a hi', ' @agent-b' remains.
  expect(resolveGiven(' @agent-b', readGiven(draft), canBasic)).toEqual([{ at: 1, key: 'crew 2' }])
  // Taking a name before an existing mention shifts the existing mention.
  const firstAgent = canBasic.find(({ key }) => key === 'crew 1')
  if (!firstAgent) throw new Error('missing agent')
  const inserted = takenAfter({ text: 'Hi @ag and @agent-b', given: [{ at: 11, key: 'crew 2' }] }, 3, 6, firstAgent, canBasic)
  expect(inserted.text).toBe('Hi @agent-a and @agent-b')
  expect(inserted.given).toEqual([{ at: 3, key: 'crew 1' }, { at: 16, key: 'crew 2' }])
})

test('the list for what is typed so far', () => {
  const { special, here, others } = whoCanBeNamed({ issue: 'TST-21' }, [a, b], [c])
  const all = [...special, ...here, ...others]
  const keys = (text: string, given: Mention[] = []) => choicesFor(text.replace('|', ''), text.indexOf('|'), all, given)?.keys
  expect(keys('@|')).toEqual(['holder', 'everybody', 'crew 1', 'crew 2', 'crew 3'])
  expect(keys('@agent|')).toEqual(['crew 1', 'crew 2', 'crew 3'])
  expect(keys('@who|')).toEqual(['holder'])
  expect(keys('@agent-a look with @|', [{ at: 0, key: 'crew 1' }])).toEqual(['holder', 'everybody', 'crew 2', 'crew 3'])
  // It stands in the text but names nobody, so it can still be named.
  expect(keys('@agent-a look with @|')).toContain('crew 1')
  // The one that is just typed out stays until it is taken.
  expect(keys('@agent-a|', [{ at: 0, key: 'crew 1' }])).toEqual(['crew 1'])
  expect(keys('@agent-a |', [{ at: 0, key: 'crew 1' }])).toBeUndefined()
  expect(keys('nobody|')).toBeUndefined()
})

test('a name takes the place of what was typed', () => {
  expect(withName('look @ag', 5, 8, 'agent-a')).toEqual({ text: 'look @agent-a ', caret: 14 })
  expect(withName('look @ag please', 5, 8, 'agent-a')).toEqual({ text: 'look @agent-a please', caret: 14 })
  // The caret stays in the line in which the name stands.
  expect(withName('look @ag\nplease', 5, 8, 'agent-a')).toEqual({ text: 'look @agent-a \nplease', caret: 14 })
})

test('whoever is typed out whole is marked first, then an agent, and never everybody', () => {
  const { special, here } = whoCanBeNamed({ issue: 'TST-21' }, [agent(4, 'agent-bb'), b, agent(5, 'Everybody'), agent(6, 'Zoë')], [])
  const all = [...special, ...here]
  const first = (typed: string) => firstOf(choicesFor(`@${typed}`, typed.length + 1, all, [])?.keys ?? [], typed, all)
  expect(first('')).toBe('crew 4')
  expect(first('agent')).toBe('crew 4')
  expect(first('agent-b')).toBe('crew 2')
  expect(first('AGENT-B')).toBe('crew 2')
  expect(first('every')).toBe('crew 5')
  expect(first('whoever')).toBe('holder')
  expect(first('Zoe\u0308')).toBe('crew 6')
  expect(firstOf([], 'agent-b', all)).toBeUndefined()
})

test('in code and in a link nobody is named, as in the message later', () => {
  const givenIn = (text: string) => givenAfter({ text: '', given: [] }, text, true, canBasic)
  const named = (text: string) => writtenOf(text, givenIn(text), canBasic).chosen.map(({ label }) => label)
  expect(named('run `@agent-a` for @agent-b')).toEqual(['agent-b'])
  // Without its other end it isn't code.
  expect(named('run `@agent-a')).toEqual(['agent-a'])
  expect(named('``` \n@agent-a\n```\n@agent-b')).toEqual(['agent-b'])
  expect(named('    @agent-a')).toEqual([])
  expect(named('[@agent-a](https://b.example) and **@agent-b**')).toEqual(['agent-b'])
  expect(named('- [ ] @agent-a < @agent-b')).toEqual(['agent-a', 'agent-b'])
  const text = 'a `@agent-a` b @agent-b [x](y)'
  expect(piecesWritten(text, givenIn(text), canBasic).map((piece) => piece.text).join('')).toBe(text)
})

test('when the text is too long to read in time, nobody is named and tooLong is true', () => {
  const huge = `@agent-a ${'a'.repeat(50_000)}`
  const over = writtenOf(huge, [{ at: 0, key: 'crew 1' }], canBasic)
  expect(over.tooLong).toBe(true)
  expect(over.chosen).toEqual([])
  expect(over.pieces.some(({ is }) => is === 'name')).toBe(false)
  // Even without mentions, an oversized text reports tooLong.
  expect(writtenOf('a'.repeat(50_001), [], canBasic).tooLong).toBe(true)
  // A timeout while parsing fails closed too.
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 300))
  const slow = writtenOf('one two three four five six `@agent-a` @agent-b', [{ at: 29, key: 'crew 1' }, { at: 39, key: 'crew 2' }], canBasic)
  expect(slow.tooLong).toBe(true)
  expect(slow.chosen).toEqual([])
  expect(slow.pieces.some(({ is }) => is === 'name')).toBe(false)
})

test('an @ whose list is closed is found again wherever it goes', () => {
  const at = (before: string, now: string) => placeOf({ at: before.indexOf('@'), text: before }, now)
  expect(at('Hi @Agent ', 'Hi @Agent x')).toBe(3)
  expect(at('Hi @Agent ', 'Hello, @Agent ')).toBe(7)
  expect(at('Hi @Agent ', '@Agent ')).toBe(0)
  expect(at('Hi @Agent ', 'Hi @Agent @')).toBe(3)
  expect(at('@', '@a')).toBe(0)
  expect(at('Hi @Agent ', 'Hi ')).toBeNull()
  // With nothing behind it, it is as good as a new one.
  expect(at('Hi @Agent ', 'Hi @')).toBeNull()
  expect(at('@Agent ', '')).toBeNull()
})
