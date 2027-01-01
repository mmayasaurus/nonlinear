import { describe, expect, it } from 'vitest'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { AgentNow, PauseView, StoppedView } from '../rooms/made-of.ts'
import { allowanceWords, groupsThere, isPaused, whatNow, whatStopped } from './there.ts'

const now = new Date(2026, 11, 29, 14, 55).getTime()
const HOUR = 60 * 60_000
const member = (id: number, more: Partial<CrewMember> = {}, account = 'Codex'): CrewMember => ({
  crew: { id, name: `agent-${String(id)}`, family: 'Claude', portrait: null, strengths: '', account, teams: [], teams_in_trash: [], on_shift: true },
  working: false, last_heard: now, work: { has: [], checks: [], owns: [], lately: [], pulls: [], pulls_in_all: 0, waiting_on_you: 0, held_by: [] }, ...more,
})
const offShift = (id: number): CrewMember => {
  const one = member(id)
  return { ...one, crew: { ...one.crew, on_shift: false } }
}
const agent = (id: number, more: Partial<AgentNow>): AgentNow => ({
  id, name: `agent-${String(id)}`, family: 'Claude', portrait: null, shift: 'free', stuck: null, waiting_on_you: false, checks: null, leads: null, finished_at: null, used_up: null, ...more,
})
const having = (id: string, done_means: [number, number]) => ({ work: { ...member(0).work, has: [{ id, done_means } as CrewMember['work']['has'][number]] } })
const words = (id: number, more: Partial<AgentNow>, its: Partial<CrewMember> = {}, isOnHold = false) => whatNow({ member: member(id, its), now: agent(id, more) }, isOnHold, now)

describe('who stands in which group', () => {
  it('shows only groups with somebody in them, in one order', () => {
    const groups = groupsThere(
      [1, 2, 3, 4, 5, 6].map((id) => member(id)),
      [
        agent(1, { shift: 'off' }), agent(2, { shift: 'free' }), agent(3, { shift: { out_of_plan: { until: now + 99 * HOUR, holds: ['TST-34'] } }, used_up: 'Week' }),
        agent(4, { shift: { resting: { until: now + HOUR, holds: ['TST-33'] } }, used_up: '5 hours' }), agent(5, { shift: { quiet: ['TST-1'] } }), agent(6, { shift: { working: [] } }),
      ],
      null,
    )
    expect(groups.map(({ title, note }) => `${title}: ${note}`)).toEqual([
      'On shift, 3: ', 'Resting, 1: Its 5 hours are used up. It keeps its issue and comes back by itself.', 'Out of plan, 1: This week’s usage is used up.', 'Not on shift, 1: ',
    ])
  })

  it('says of several only what is so for all of them', () => {
    const resting = (id: number, used_up: string) => agent(id, { shift: { resting: { until: null, holds: [] } }, used_up })
    const note = (...there: AgentNow[]) => groupsThere(there.map(({ id }) => member(id)), there, null)[0]?.note
    expect(note(resting(1, '5 hours'))).toBe('Its 5 hours are used up. It comes back by itself.')
    expect(note(resting(1, '5 hours'), resting(2, '5 hours'))).toBe('Their 5 hours are used up. They keep their issues and come back by themselves.')
    expect(note(resting(1, '5 hours'), resting(2, 'Opus'))).toBe('They keep their issues and come back by themselves.')
    expect(note(resting(1, 'Opus'))).toBe('“Opus” is used up. It comes back by itself.')
    const mixed = groupsThere([member(1), member(2)], [resting(1, 'Included, This week'), resting(2, 'Model A, This week')], null)
    expect(mixed[0]?.rows.map((row) => row.usedUp)).toEqual(['This week’s usage is used up.', 'This week’s usage for Model A is used up.'])
  })

  it('keeps a model’s own allowance distinct from the included one for the same period', () => {
    const account = 'Plan, account 2'
    expect(allowanceWords('Included, This week', account).nearly).toBe('This week’s usage of Plan, account 2 is nearly used up')
    expect(allowanceWords('Model A, This week', account).nearly).toBe('This week’s usage of Plan, account 2 for Model A is nearly used up')
    expect(allowanceWords('This week, Model A').used).toBe('This week’s usage for Model A is used up.')
  })

  it('goes by the crew itself as long as nothing more is known', () => {
    expect(groupsThere([member(1, { working: true }), member(2), offShift(3)], [], null).map(({ id }) => id)).toEqual(['shift', 'off'])
  })

  it('has other groups when everything is stopped, and whoever joined since wasn’t working', () => {
    const stopped: StoppedView = { at: now, agents: [{ crew: 1, how: 'asked', was: null, where: 'the app', heard_at: null }, { crew: 2, how: 'ended', was: 'TST-1', where: null, heard_at: null }] }
    expect(groupsThere([member(1), member(2), member(3)], [], stopped).map(({ title }) => title)).toEqual(['Stopped, 1', 'Asked to stop, 1', 'Weren’t working, 1'])
  })
})

describe('what each is doing', () => {
  it('says what it has, and how far that is', () => {
    const resting: Partial<AgentNow> = { shift: { resting: { until: null, holds: ['TST-33'] } } }
    expect(words(1, resting, having('TST-33', [1, 2])).words).toBe('Has TST-33, half done')
    expect(words(1, resting, having('TST-33', [2, 3])).words).toBe('Has TST-33, 2 of 3 done')
    expect(words(1, resting, having('TST-33', [0, 0])).words).toBe('Has TST-33')
    expect(words(1, { shift: { resting: { until: null, holds: ['TST-1', 'TST-2'] } } }).words).toBe('Has TST-1 and TST-2')
  })

  it('offers what waits only for somebody who is out of plan', () => {
    expect(words(1, { shift: { out_of_plan: { until: now, holds: ['TST-34'] } } })).toEqual({ words: 'Has TST-34', color: 'ink', waits: ['TST-34'] })
    expect(words(1, { shift: { resting: { until: null, holds: ['TST-34'] } } }).waits).toEqual([])
  })

  it('says of whoever has nothing whether it may take something', () => {
    expect(words(1, { shift: 'free' }).words).toBe('Can take something')
    expect(words(1, { shift: 'free' }, {}, true).words).toBe('Paused, takes nothing new')
    expect(words(1, { shift: 'off' }).words).toBe('Nothing to do')
    // Whoever has an issue works on, paused or not.
    expect(words(1, { shift: { working: ['TST-1'] } }, {}, true).words).toBe('Working on TST-1')
  })

  it('keeps the color of what needs the owner', () => {
    expect(words(1, { shift: { working: ['TST-1'] }, stuck: 'TST-1' })).toMatchObject({ words: 'Stuck on TST-1', color: 'stuck' })
    expect(words(1, { shift: { working: [] }, waiting_on_you: true })).toMatchObject({ words: 'Waiting on you', color: 'ask' })
  })
})

it('a pause holds for an agent by who it is and what it runs on, and not when it is over', () => {
  const pause = (what: PauseView['what'], until: number | null = null): PauseView => ({ id: 1, what, name: '', by: 'owner', at: now, until })
  const held = (one: PauseView) => isPaused(member(1), [one], now)
  expect([held(pause('all')), held(pause({ crew: 1 })), held(pause({ account: 'Codex' }))]).toEqual([true, true, true])
  expect([held(pause({ crew: 2 })), held(pause({ account: 'GLM' })), held(pause({ team: 'TST' })), held(pause({ project: 1 }))]).toEqual([false, false, false, false])
  expect([held(pause('all', now)), held(pause('all', now + 1))]).toEqual([false, true])
})

describe('after everything was stopped', () => {
  const said = (more: Partial<AgentNow>, one?: Partial<StoppedView['agents'][number]>) => {
    const { words, right } = whatStopped({ member: member(1), now: agent(1, more) }, one && { crew: 1, how: 'ended', was: null, where: null, heard_at: null, ...one }, now)
    return [words, right]
  }
  it('says what each was at', () => {
    expect(said({ leads: 'the move' }, { was: null })).toEqual(['Was leading the move', null])
    expect(said({ checks: 'TST-28' }, { was: 'TST-28' })).toEqual(['Was checking TST-28', null])
    expect(said({}, { was: 'TST-21' })).toEqual(['Was at TST-21', null])
  })
  it('says who has heard it', () => {
    expect(said({}, { how: 'asked', heard_at: now })).toEqual(['Heard it at 2:55 PM', ''])
    expect(said({ waiting_on_you: true }, { how: 'asked' })).toEqual(['Hasn’t heard it yet. Close it in the other program if it can’t wait.', ''])
    expect(said({}, { how: 'asked' })).toEqual(['Hasn’t heard it yet. Close it in the other program if it can’t wait.', ''])
  })
  it('says who comes back, and when', () => {
    expect(said({ shift: { resting: { until: now + HOUR, holds: ['TST-33'] } } })).toEqual(['Resting. Has TST-33', 'Back at 3:55 PM'])
    expect(said({ shift: { out_of_plan: { until: now + 48 * HOUR, holds: [] } } })).toEqual(['Plan exhausted', 'Back on Thursday at 2:55 PM'])
    expect(said({ shift: 'off' })).toEqual(['Not on shift', null])
  })
})
