import { describe, expect, test } from 'vitest'
import type { AgentNow, Line, NamedView, SaidView } from './made-of.ts'
import { agentsReach, atTime, beginning, choiceSaid, circleSaid, circleWhy, groupsOf, hearingSaid, isOwn, isSettled, nowSaid, reachOf, roomKey, settledSaid, talksOf, untilDay, whoIsIn, writerOf, type Hearing } from './words.ts'

/** A Tuesday, 2:55 PM, wherever the test runs. */
const now = new Date(2026, 11, 29, 14, 55).getTime()
const at = (hours: number, minutes = 0, days = 0) => new Date(2026, 11, 29 + days, hours, minutes).getTime()

const agent = (name: string, more: Partial<AgentNow> = {}): AgentNow => ({
  id: name.charCodeAt(name.length - 1) - 96, name, family: 'Claude', portrait: null, shift: 'free', stuck: null, waiting_on_you: false,
  checks: null, leads: null, finished_at: null, used_up: null, ...more,
})
const working = agent('agent-a', { shift: { working: ['TST-14'] } })
const other = agent('agent-b', { shift: { working: ['TST-21'] } })
const resting = agent('agent-c', { shift: { resting: { until: at(16, 10), holds: ['TST-33'] } } })
const out = agent('agent-d', { shift: { out_of_plan: { until: at(19, 0, 3), holds: ['TST-34'] } } })
const off = agent('agent-e', { shift: 'off' })
const finished = agent('agent-f', { finished_at: at(14, 10) })

const said = (id: number, more: Partial<SaidView> = {}): SaidView => ({
  id: { message: id }, by: 'agent-a', at: id, text: `Message ${String(id)}`, outside: false, answers: null, names: [], files: [], became: [], settled: null, opened_again: null, ...more,
})
const lines = (...all: SaidView[]): Line[] => all.map((one) => ({ said: one }))

test('each room has a key of its own, and that of an issue is the issue', () => {
  expect(['everyone' as const, { project: 3 }, { issue: 'TST-21' }, { one: 3 }, { pair: [7, 2] as [number, number] }, { pair: [2, 7] as [number, number] }].map(roomKey))
    .toEqual(['room-everyone', 'room-project-3', 'TST-21', 'room-one-3', 'room-pair-2-7', 'room-pair-2-7'])
})

describe('talks', () => {
  const shown = (all: Line[]) => talksOf(all).map((one) => (one.is === 'talk' ? [one.key, ...one.answers.map(({ id }) => ('message' in id ? id.message : 0))] : one.key))
  test('an answer stands below what it answers, and an answer to an answer in the same place', () => {
    expect(shown(lines(said(1), said(2, { answers: { message: 1 } }), said(3), said(4, { answers: { message: 2 } })))).toEqual([['m1', 2, 4], ['m3']])
  })
  test('nothing is left out: not without its beginning, and not in a circle', () => {
    expect(shown(lines(said(5, { answers: { message: 1 } }), said(6, { answers: { message: 5 } })))).toEqual([['m5', 6]])
    expect(shown(lines(said(1, { answers: { message: 2 } }), said(2, { answers: { message: 1 } }))).flat()).toHaveLength(2)
    expect(shown(lines(said(1, { answers: { message: 1 } })))).toEqual([['m1']])
    // A comment and a message with the same number are two things.
    expect(shown(lines(said(1), said(2, { answers: { comment: 1 } })))).toEqual([['m1'], ['m2']])
  })
  test('a settled one says who did it, how much there is, and how it began', () => {
    expect(talksOf(lines(said(1, { settled: ['owner', 3] }), said(2))).map(isSettled)).toEqual([true, false])
    expect(settledSaid('owner', 3)).toEqual({ who: 'Resolved by you', many: '3 answers' })
    expect(settledSaid('agent-a', 1)).toEqual({ who: 'Resolved by agent-a', many: '1 answer' })
    expect(settledSaid('agent-a', 0).many).toBe('no answers')
    expect(beginning('  Do all of them come along?\nI ask because …')).toBe('Do all of them come along?')
    expect(beginning('🎉'.repeat(70))).toBe(`${'🎉'.repeat(60)}…`)
  })
  test('how one began, cut at a word, and without letters that turn others around', () => {
    expect(beginning(`${'word '.repeat(11)}another one`)).toBe(`${'word '.repeat(11).trim()}…`)
    expect(beginning(`${'word '.repeat(11)}total another`)).toBe(`${'word '.repeat(11)}total…`)
    expect(beginning('pay\u202egnp.exe\u2066 and ab')).toBe('paygnp.exe and ab')
  })
  test('a long chain, in which each answers the one before, is one talk, and takes no time', () => {
    const count = 10_000
    const chain = Array.from({ length: count }, (_, i) => said(i + 1, i === 0 ? {} : { answers: { message: i } }))
    let steps = 0
    const counted = chain.map((it) => ({ said: new Proxy(it, { get: (one, key) => { if (key === 'answers') steps++; return Reflect.get(one, key) as unknown } }) }))
    const [talk, ...others] = talksOf(counted)
    expect(others).toEqual([])
    expect(talk?.is === 'talk' && talk.answers.length).toBe(count - 1)
    // Nobody goes up the whole chain for each of them: that would be 50 million steps.
    expect(steps).toBeLessThan(10 * count)
  })
})

test('a time inside a sentence', () => {
  expect(atTime(at(16, 10), now)).toBe('at 4:10 PM')
  expect(atTime(at(9, 0, 1), now)).toBe('tomorrow at 9:00 AM')
  expect(atTime(at(19, 0, 3), now)).toBe('on Friday at 7:00 PM')
  expect([at(16, 10), at(9, 0, 1), at(19, 0, 3), at(9, 0, 11)].map((one) => untilDay(one, now))).toEqual(['4:10 PM', 'tomorrow', 'Friday', 'January 9'])
})

test('whoever can be named, and when they hear of it', () => {
  expect([working, resting, out, off, finished].map((one) => choiceSaid(one, now))).toEqual([
    'Hears it at its next step', 'Resting, hears it at 4:10 PM', 'Out of plan, hears it on Friday at 7:00 PM', 'Not on shift, hears it when it returns', 'Finished, hears it when it resumes',
  ])
  // Its time is over, and it has given no sign yet.
  expect(choiceSaid(agent('agent-c', { shift: { resting: { until: at(14), holds: [] } } }), now)).toBe('Resting, hears it when it returns')
  expect(choiceSaid(agent('agent-c', { shift: { resting: { until: null, holds: [] } } }), now)).toBe('Resting, hears it when it returns')
})

describe('below the field', () => {
  const none: Hearing = { room: 'everyone', named: [], everybody: false, holder: undefined, asHolder: false, both: [], circle: false }
  const says = (more: Partial<Hearing>) => hearingSaid({ ...none, ...more }, now)
  test('nobody is named', () => {
    expect(says({})).toBe('Everybody reads it the next time they look. Type @ and an agent’s name to reach them at their next step.')
    expect(says({ room: { project: 1 } })).toMatch(/^Everybody here reads it/)
    // On an issue, whoever has it is told in any case.
    expect(says({ room: { issue: 'TST-21' }, holder: other })).toBe('agent-b hears this at its next step. Everybody else reads it the next time they look.')
    expect(says({ room: { issue: 'TST-21' } })).toBe(says({ room: { issue: 'TST-21' }, asHolder: true }))
  })
  test('those who are named, together if they hear it at the same moment', () => {
    expect(says({ named: [working] })).toBe('agent-a hears this at its next step. Everybody else reads it the next time they look.')
    expect(says({ named: [working, resting, other, finished] })).toBe(
      'agent-a and agent-b hear this at their next step. agent-c hears this at 4:10 PM. agent-f hears this when it resumes. Everybody else reads it the next time they look.',
    )
    expect(says({ named: [off, agent('agent-g', { shift: 'off' })] })).toMatch(/^agent-e and agent-g hear this when they return\./)
    expect(says({ everybody: true, named: [working] })).toBe('Everyone on shift gets this at their next step.')
  })
  test('whoever has the issue', () => {
    const room = { issue: 'TST-21' }
    expect(says({ room, asHolder: true, holder: other, named: [other] })).toBe('agent-b hears this at its next step. Everybody else reads it the next time they look.')
    expect(says({ room, asHolder: true })).toBe('The agent with the current or next claim gets your message. Everybody here reads it the next time they look.')
  })
  test('two agents', () => {
    const room = { pair: [1, 2] as [number, number] }
    expect(says({ room, both: [working, other] })).toBe('Both hear it at their next step.')
    expect(says({ room, both: [working, resting] })).toBe('agent-a hears it at its next step. agent-c hears it at 4:10 PM.')
  })
  test('after a circle', () => {
    expect(says({ circle: true })).toBe('Send a message to resume notifications between these agents.')
    expect(says({ circle: true, named: [working] })).toMatch(/^agent-a hears/)
  })
  test('when the text is too long to read in time, nobody is told by a name', () => {
    expect(says({ tooLong: true })).toBe('This message is too long to scan in time. Mentions won’t notify anyone. Everybody reads it the next time they look.')
    expect(says({ room: { project: 1 }, tooLong: true })).toBe('This message is too long to scan in time. Mentions won’t notify anyone. Everybody here reads it the next time they look.')
    expect(says({ room: { issue: 'TST-21' }, holder: other, tooLong: true })).toBe(
      'This message is too long to scan in time. Mentions won’t notify anyone. agent-b hears this at its next step. Everybody else reads it the next time they look.',
    )
    expect(says({ circle: true, tooLong: true })).toBe('This message is too long to scan in time. Mentions won’t notify anyone. Send a message to resume notifications between these agents.')
    expect(says({ room: { pair: [1, 2] }, both: [working, other], tooLong: true })).toBe('Both hear it at their next step.')
  })
})

describe('how far a message got', () => {
  const named = (state: NamedView['state'], who: NamedView['who'] = { crew: 1 }): NamedView => ({ who, to: 1, state })
  const one = (state: NamedView['state']) => reachOf(named(state), 'agent-a', undefined, now)
  test('each state in words, alone and among others', () => {
    expect(one({ read: at(14, 54) })).toMatchObject({ mark: 'check', state: 'Read 2:54 PM', more: null, sentence: 'agent-a read it at 2:54 PM.' })
    expect(one({ told: at(14, 53) })).toMatchObject({ state: 'Told 2:53 PM', more: 'No read receipt yet' })
    expect(one({ waits: 'working' })).toMatchObject({ state: 'Not notified yet', more: 'Hears it at its next step', sentence: 'agent-a gets this at its next step.' })
    expect(one({ waits: { finished: at(14, 10) } })).toMatchObject({ isFinished: true, sentence: 'agent-a finished at 2:10 PM. It gets this message when it resumes.' })
    expect(one({ waits: { resting: at(16, 10) } }).sentence).toBe('agent-a gets this at 4:10 PM.')
    expect(one({ not_told: 'talk_off' }).sentence).toBe('agent-a won’t be notified. Agent conversations are off.')
  })
  test('somebody who is no agent, or has gone', () => {
    expect(reachOf({ who: 'holder', to: null, state: { waits: 'working' } }, undefined, 'TST-21', now).name).toBe('Whoever has TST-21')
    expect(reachOf(named({ waits: 'working' }), undefined, undefined, now).name).toBe('A former Crew member')
  })
  test('below a message of an agent only what one may wonder about', () => {
    const says = (state: NamedView['state'], answers: SaidView[] = []) => agentsReach(said(1, { at: at(14, 31), names: [named(state)] }), answers, () => 'agent-b', undefined, now)
    expect(says({ waits: 'working' })).toMatchObject({ sentence: 'agent-b gets this at its next step.' })
    expect(says({ read: at(14, 33) })).toBeNull()
    expect(says({ read: at(14, 33) }, [said(2, { by: 'agent-b', at: at(14, 34) })])).toEqual({ answered: 'agent-b got this at its next step and answered in 3 minutes.' })
    // Somebody outside who calls themselves the same hasn't answered for it.
    expect(says({ read: at(14, 33) }, [said(2, { by: 'agent-b', outside: true, at: at(14, 34) })])).toBeNull()
    // The card below says that already.
    expect(says({ not_told: 'rounds' })).toBeNull()
    expect(agentsReach(said(1), [], () => undefined, undefined, now)).toBeNull()
  })
})

test('who is in a room, and what they do', () => {
  const words = (one: AgentNow, room: Parameters<typeof nowSaid>[1] = 'everyone') => nowSaid(one, room, now).words
  expect(words(working)).toBe('Working on TST-14')
  expect(words({ ...other, stuck: 'TST-21' }, { issue: 'TST-21' })).toBe('Has TST-21, and is stuck')
  expect(nowSaid({ ...other, stuck: 'TST-21' }, 'everyone', now)).toEqual({ words: 'Stuck on TST-21', color: 'stuck' })
  expect(words(other, { issue: 'TST-21' })).toBe('Has TST-21')
  expect([resting, out, off, finished].map((one) => words(one))).toEqual(['Resting until 4:10 PM', 'Out of plan until Friday', 'Not on shift', 'Finished at 2:10 PM'])
  expect(words({ ...working, leads: 'the move' })).toBe('Leads the move')
  expect(words({ ...working, leads: 'Claims' }, { project: 1 })).toBe('Leads this project')
  expect(words(agent('agent-a', { checks: 'TST-28' }))).toBe('Checking TST-28')
  expect(words({ ...working, waiting_on_you: true })).toBe('Waiting on you')

  const all = [working, resting, off]
  expect(groupsOf('everyone', all).map(({ title }) => title)).toEqual(['On shift, 1', 'Away, 2'])
  expect(groupsOf({ project: 1 }, all).map(({ title }) => title)).toEqual(['Works here, 3'])
  expect(groupsOf({ project: 1 }, [])).toEqual([])
  expect(whoIsIn('everyone', [working, { ...other, family: 'Codex' }, { ...off, family: 'GLM' }])).toEqual({ many: '3 agents', makers: ' from 3 makers' })
  expect(whoIsIn({ project: 1 }, [working])).toEqual({ many: '1 agent', makers: '' })
  // Two makers are nothing to mention, and in a project it isn't said at all.
  expect(whoIsIn('everyone', [working, { ...other, family: 'Codex' }]).makers).toBe('')
  expect(whoIsIn({ project: 1 }, [working, { ...other, family: 'Codex' }, { ...off, family: 'GLM' }]).makers).toBe('')
  expect(whoIsIn({ issue: 'TST-1' }, []).many).toBe('Only you')
})

test('somebody outside is neither the owner nor one of the crew, whatever they call themselves', () => {
  const crew = [{ name: 'agent-a' }]
  expect([said(1, { by: 'owner' }), said(1, { by: 'owner', outside: true }), said(1, { by: 'agent-a' })].map(isOwn)).toEqual([true, false, false])
  expect(writerOf(said(1, { by: 'agent-a' }), crew)).toBe(crew[0])
  expect(writerOf(said(1, { by: 'agent-a', outside: true }), crew)).toBeUndefined()
})

test('whoever has the issue and is named too hears it once, however often the server says who that is', () => {
  const says = (holder: AgentNow) => hearingSaid({ room: { issue: 'TST-34' }, named: [other], everybody: false, asHolder: true, holder, both: [], circle: false }, now)
  expect(says({ ...other })).toBe('agent-b hears this at its next step. Everybody else reads it the next time they look.')
  expect(says(working)).toBe('agent-b and agent-a hear this at their next step. Everybody else reads it the next time they look.')
})

test('back and forth', () => {
  const circle = { room: { issue: 'TST-34' }, room_name: 'TST-34', between: ['agent-a', 'agent-b'] as [string, string], rounds: 3 }
  expect(circleSaid(circle)).toBe('agent-a and agent-b went back and forth 3 times')
  expect(circleSaid({ ...circle, rounds: 1 })).toBe('agent-a and agent-b went back and forth once')
  expect(circleWhy(circle)).toMatch(/^Nothing has changed on TST-34 in between\. Nonlinear/)
  expect(circleWhy({ ...circle, room: 'everyone' })).toMatch(/^Nothing else happened there/)
})
