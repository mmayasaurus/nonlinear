import { listed } from '../../parts/listed.ts'
import type { Color } from '../../theme/palettes.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { AgentNow, Ms, PauseView, StoppedView } from '../rooms/made-of.ts'
import { atTime, holdsOf, nowSaid } from '../rooms/words.ts'
import { doingFor, runningAs } from './words.ts'

// Who stands where in "Who is there", and what is said about each. The page only draws it.

export function agentNow(member: CrewMember, projects: readonly { lead: string | null; name: string }[]): AgentNow {
  const { work, plan } = member
  const crew = runningAs(member)
  const doing = doingFor(member)
  const holds = work.has.map(({ id }) => id)
  const out = plan?.resting && 'out' in plan.left ? plan.left.out : null
  const until = out?.starts_anew ?? null
  const shift = (): AgentNow['shift'] => {
    if (out) return plan?.out_of_plan && until !== null ? { out_of_plan: { until, holds } } : { resting: { until, holds } }
    if (!crew.on_shift) return 'off'
    return holds.length || work.checks.length || work.waiting_on_you ? { working: holds } : 'free'
  }
  return {
    id: crew.id, name: crew.name, family: crew.family, portrait: crew.portrait,
    doing: { ...doing, questions: work.waiting_on_you }, shift: shift(),
    waiting_on_you: work.waiting_on_you > 0, checks: work.checks[0]?.id ?? null,
    leads: projects.find(({ lead }) => lead === crew.name)?.name ?? null,
    stuck: work.has.find(({ flags }) => flags.includes('stuck'))?.id ?? null,
    finished_at: null, used_up: out?.allowance ?? null,
  }
}

export type GroupId = 'shift' | 'resting' | 'out' | 'free' | 'off' | 'ended' | 'asked' | 'idle'

/** One of the crew, with what is known about it now. */
export interface There {
  member: CrewMember
  /** Nothing if the server hasn't said it yet. */
  now: AgentNow | undefined
  /** Shown in the row when a single allowance can’t describe the group. */
  usedUp?: string
}

export interface Group {
  id: GroupId
  title: string
  /** Behind the title, for all who stand in it. */
  note: string
  rows: readonly There[]
}

const titles: Record<GroupId, string> = {
  shift: 'On shift', resting: 'Resting', out: 'Out of plan', free: 'Free', off: 'Not on shift',
  ended: 'Stopped', asked: 'Asked to stop', idle: 'Weren’t working',
}

function groupOf({ member, now }: There): GroupId {
  if (!now) return member.crew.on_shift ? (member.working ? 'shift' : 'free') : 'off'
  const { shift } = now
  if (shift === 'free' || shift === 'off') return shift
  if ('resting' in shift) return 'resting'
  return 'out_of_plan' in shift ? 'out' : 'shift'
}

// A provider can put the model before the period or after it. Keep the
// account separate, since its name can have commas of its own.
export function allowanceWords(name: string, account?: string, several = false) {
  const match = /^(?:(.+), )?((?:This )?week|\d+ (?:hours|minutes|days))(?:, (.+))?$/i.exec(name)
  const [, before, period, after] = match ?? []
  const scope = after ?? before
  const which = !scope || scope === 'Included' ? '' : ` for ${scope}`
  const on = account ? ` on ${account}` : ''
  if (period && /week/i.test(period)) {
    const usage = `This week’s usage${account ? ` of ${account}` : ''}${which}`
    return { nearly: `${usage} is nearly used up`, used: `${usage} is used up.`, share: `its weekly allowance${which}` }
  }
  if (period) {
    const length = period.replace(' ', '-').replace(/s$/, '')
    return {
      nearly: `The ${length} allowance${on}${which} is nearly used up`,
      used: `${several ? 'Their' : 'Its'} ${period}${which} are used up.`,
      share: `its ${period}${which}`,
    }
  }
  return { nearly: `The “${name}” allowance${on} is nearly used up`, used: `“${name}” is used up.`, share: `its “${name}” allowance` }
}

function noteOf(id: GroupId, rows: readonly There[], used: string): string {
  if (id === 'ended') return 'They keep their issues, and what they wrote is kept.'
  if (id === 'asked') return `You opened ${rows.length === 1 ? 'this one' : 'these'} yourself, so Nonlinear can only ask.`
  if (id !== 'resting' && id !== 'out') return ''
  const [one] = rows
  if (id === 'out') return used
  const has = rows.length === 1 && one?.now ? holdsOf(one.now.shift).length : 0
  const comes = rows.length > 1 ? 'They keep their issues and come back by themselves.'
    : has === 0 ? 'It comes back by itself.'
      : `It keeps its ${has === 1 ? 'issue' : 'issues'} and comes back by itself.`
  return `${used} ${comes}`.trim()
}

/** The groups, and in each the crew in the order in which it stands. None is empty. */
export function groupsThere(members: readonly CrewMember[], there: readonly AgentNow[], stopped: StoppedView | null): Group[] {
  const known = new Map(there.map((one) => [one.id, one]))
  const how = new Map(stopped?.agents.map((one) => [one.crew, one.how]))
  const rows = members.map((member): There => ({ member, now: known.get(member.crew.id) }))
  const order: readonly GroupId[] = stopped ? ['ended', 'asked', 'idle'] : ['shift', 'resting', 'out', 'off']
  const of = (row: There) => {
    if (stopped) return how.get(row.member.crew.id) ?? 'idle'
    const group = groupOf(row)
    return group === 'free' ? 'shift' : group
  }
  return order.flatMap((id) => {
    const its = rows.filter((row) => of(row) === id)
    if (!its.length) return []
    const name = its[0]?.now?.used_up
    const mixed = (id === 'resting' || id === 'out') && its.some(({ now }) => now?.used_up !== name)
    const used = !mixed && name ? allowanceWords(name, undefined, its.length > 1).used : ''
    const show = (row: There) => row.now?.used_up ? { ...row, usedUp: allowanceWords(row.now.used_up).used } : row
    return [{ id, title: `${titles[id]}, ${String(its.length)}`, note: noteOf(id, its, used), rows: mixed ? its.map(show) : its }]
  })
}

/** Whether somebody gets no new issue because of who they are or what they run on. A pause of a
    team or a project holds for its issues, and not for an agent. */
export function isPaused(member: Pick<CrewMember, 'crew' | 'plan'>, pauses: readonly PauseView[], now: Ms): boolean {
  const crew = runningAs(member)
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
    const { words, color } = doingFor(member)
    return says(words, color)
  }
  const holds = holdsOf(now.shift)
  switch (groupOf({ member, now })) {
    case 'free': {
      const left = member.plan?.left
      return nothing(left && 'out' in left && left.out.allowance === null ? 'Waiting for a plan reading' : 'Can take something')
    }
    case 'off': return member.work.has.length > 0 ? says(`Has ${listed(member.work.has.map(({ id }) => id))}`) : nothing('Nothing to do')
    case 'resting':
    case 'out': {
      const checking = member.work.checks.map(({ id }) => id)
      const work = holds.length ? `Has ${listed(holds)}${howFar(member, holds)}` : ''
      const checks = checking.length ? `Checking ${listed(checking)}` : ''
      return says([work, checks].filter(Boolean).join('. ') || 'Has nothing now', 'ink', typeof now.shift === 'object' && 'out_of_plan' in now.shift ? holds : [])
    }
    default: {
      const { words, color } = now.doing ?? nowSaid(now, 'everyone', at)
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
    const was = one.was ? `Was working on ${one.was}. ` : ''
    if (one.heard_at !== null) return says(`${was}Told to stop ${atTime(one.heard_at, at)}.`, '')
    return says(`${was}Not confirmed yet. To stop it now, close it in ${one.where ?? 'the other program'}.`, '', 'prog')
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
