import { listed } from '../../parts/listed.ts'
import type { Color } from '../../theme/palettes.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { AgentNow, Ms, PauseView, StoppedView } from '../rooms/made-of.ts'
import { atTime, holdsOf, nowSaid } from '../rooms/words.ts'
import { doingNow } from './words.ts'

// Who stands where in "Who is there", and what is said about each. The page only draws it.

export type GroupId = 'shift' | 'resting' | 'out' | 'free' | 'off' | 'ended' | 'asked' | 'idle'

/** One of the crew, with what is known about it now. */
export interface There {
  member: CrewMember
  /** Nothing if the server hasn't said it yet. */
  now: AgentNow | undefined
}

export interface Group {
  id: GroupId
  title: string
  /** Behind the title, for all who stand in it. */
  note: string
  rows: readonly There[]
}

const titles: Record<GroupId, string> = {
  shift: 'On shift', resting: 'Resting', out: 'Plan exhausted', free: 'Free', off: 'Not on shift',
  ended: 'Stopped', asked: 'Asked to stop', idle: 'Weren’t working',
}

function groupOf({ member, now }: There): GroupId {
  if (!now) return member.crew.on_shift ? (member.working ? 'shift' : 'free') : 'off'
  const { shift } = now
  if (shift === 'free' || shift === 'off') return shift
  if ('resting' in shift) return 'resting'
  return 'out_of_plan' in shift ? 'out' : 'shift'
}

/** "Its 5 hours are used up.", for all in a group whose allowance has the same name. */
function usedUp(rows: readonly There[]): string {
  const names = new Set(rows.map(({ now }) => now?.used_up ?? ''))
  const [name = ''] = names
  if (names.size !== 1 || name === '') return ''
  const its = rows.length === 1 ? 'Its' : 'Their'
  if (/^week$/i.test(name)) return 'The week is used up.'
  return /^\d+ hours$/.test(name) ? `${its} ${name} are used up.` : `“${name}” is used up.`
}

function noteOf(id: GroupId, rows: readonly There[]): string {
  if (id === 'ended') return 'They keep their issues, and what they wrote is kept.'
  if (id === 'asked') return `You opened ${rows.length === 1 ? 'this one' : 'these'} yourself, so Nonlinear can only ask.`
  if (id === 'out') return usedUp(rows)
  if (id !== 'resting') return ''
  const [one] = rows
  const has = rows.length === 1 && one?.now ? holdsOf(one.now.shift).length : 0
  const comes = rows.length > 1 ? 'They keep their issues and come back by themselves.'
    : has === 0 ? 'It comes back by itself.'
      : `It keeps its ${has === 1 ? 'issue' : 'issues'} and comes back by itself.`
  return `${usedUp(rows)} ${comes}`.trim()
}

/** The groups, and in each the crew in the order in which it stands. None is empty. */
export function groupsThere(members: readonly CrewMember[], there: readonly AgentNow[], stopped: StoppedView | null): Group[] {
  const known = new Map(there.map((one) => [one.id, one]))
  const how = new Map(stopped?.agents.map((one) => [one.crew, one.how]))
  const rows = members.map((member): There => ({ member, now: known.get(member.crew.id) }))
  const order: readonly GroupId[] = stopped ? ['ended', 'asked', 'idle'] : ['shift', 'resting', 'out', 'free', 'off']
  const of = (row: There) => (stopped ? (how.get(row.member.crew.id) ?? 'idle') : groupOf(row))
  return order.flatMap((id) => {
    const its = rows.filter((row) => of(row) === id)
    return its.length === 0 ? [] : [{ id, title: `${titles[id]}, ${String(its.length)}`, note: noteOf(id, its), rows: its }]
  })
}

/** Whether somebody gets no new issue because of who they are or what they run on. A pause of a
    team or a project holds for its issues, and not for an agent. */
export function isPaused({ crew }: Pick<CrewMember, 'crew'>, pauses: readonly PauseView[], now: Ms): boolean {
  return pauses.some(({ what, until }) => {
    if (until !== null && until <= now) return false
    if (what === 'all') return true
    if ('crew' in what) return what.crew === crew.id
    return 'account' in what && what.account === crew.account
  })
}

export interface Now {
  words: string
  color: Color
  /** Issues that wait until it is back, and could go to somebody else. */
  waits: readonly string[]
}

/** ", half done", if that is known of the one issue that it has. */
function howFar({ work: { has } }: CrewMember, holds: readonly string[]): string {
  const [first, ...others] = holds
  const [done = 0, all = 0] = (others.length === 0 && has.find(({ id }) => id === first)?.done_means) || []
  if (all === 0) return ''
  return done * 2 === all ? ', half done' : `, ${String(done)} of ${String(all)} done`
}

/** "Right now", for each in its group. */
export function whatNow({ member, now }: There, isOnHold: boolean, at: Ms): Now {
  const says = (words: string, color: Color = 'ink', waits: readonly string[] = []): Now => ({ words, color, waits })
  const nothing = (words: string) => says(isOnHold ? 'Paused, takes nothing new' : words)
  if (!now) {
    const { words, color } = doingNow(member.work, member.crew.on_shift)
    return says(words, color)
  }
  const holds = holdsOf(now.shift)
  switch (groupOf({ member, now })) {
    case 'free': return nothing('Can take something')
    case 'off': return member.work.has.length > 0 ? says(`Has ${listed(member.work.has.map(({ id }) => id))}`) : nothing('Nothing to do')
    case 'resting': return says(holds.length === 0 ? 'Has nothing now' : `Has ${listed(holds)}${howFar(member, holds)}`)
    case 'out': return says(holds.length === 0 ? 'Had nothing' : `Had ${listed(holds)}`, 'ink', holds)
    default: {
      const { words, color } = nowSaid(now, 'everyone', at)
      return says(words, color === 'mut' ? 'ink' : color)
    }
  }
}

/** The same after "Stop everything", with what stands at the right if it isn't a time. */
export function whatStopped({ member, now }: There, one: StoppedView['agents'][number] | undefined, at: Ms): Now & { right: string | null } {
  const says = (words: string, right: string | null = null, color: Color = 'ink') => ({ words, color, waits: [], right })
  if (one?.how === 'ended') {
    if (now?.leads != null) return says(`Was leading ${now.leads}`)
    if (one.was === null) return says('Had nothing')
    return says(`${now?.checks === one.was ? 'Was checking' : 'Was at'} ${one.was}`)
  }
  if (one?.how === 'asked') {
    if (one.heard_at !== null) return says(`Received stop request ${atTime(one.heard_at, at)}`, '')
    return now?.waiting_on_you ? says('Waiting on you', 'Does nothing now', 'ask') : says('Stop request pending', 'Close it there', 'prog')
  }
  const shift = now?.shift
  if (typeof shift === 'object' && 'resting' in shift) {
    const { until, holds } = shift.resting
    const has = holds.length === 0 ? '' : `. Has ${listed(holds)}${howFar(member, holds)}`
    return says(`Resting${has}`, until === null ? null : `Back ${atTime(until, at)}`)
  }
  if (typeof shift === 'object' && 'out_of_plan' in shift) return says('Plan exhausted', `Back ${atTime(shift.out_of_plan.until, at)}`)
  return says(shift === 'off' || (!now && !member.crew.on_shift) ? 'Not on shift' : 'Had nothing')
}
