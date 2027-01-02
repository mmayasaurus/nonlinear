import type { ReactElement } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { flagKind, flagName, LabelDot, PriorityMark, priorityName, ProjectMark, StatusMark, statusName, type FlagKind } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { dayInWords, Lasting, Overdue } from '../../parts/ago.tsx'
import { flagOthers, flagWords } from '../../parts/flag-words.ts'
import { listed } from '../../parts/listed.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Snoozed } from '../yours/made-of.ts'
import { untilWords } from '../yours/snooze-times.ts'
import { sizeIn } from '../estimates/scale.ts'
import { counted } from '../said/said.ts'
import { daysInStatus, type GroupOf } from './arrange.ts'
import { flagsOf } from './flags.ts'
import type { Known } from './view.ts'

export { listed }

/** What the owner is called among the owners of an issue. */
export const OWNER = 'owner'

export function whoName(name: string): string {
  return name === OWNER ? 'You' : name
}

export function faceOf(name: string, { crew }: Known): string | null {
  return crew.find((one) => one.name === name)?.portrait ?? null
}

export function Face({ name, known, size = 20 }: { name: string; known: Known; size?: number }) {
  return <Portrait name={whoName(name)} face={faceOf(name, known)} owner={name === OWNER} size={size} silent />
}

export function issues(count: number): string {
  return `${String(count)} ${count === 1 ? 'issue' : 'issues'}`
}

// ---------- Groups ----------

/** The head of a group: its words, and the mark before them. */
export function groupHead(of: GroupOf, known: Known, size = 18): { title: string; mark: ReactElement } {
  switch (of.by) {
    case 'stuck': return { title: 'Stuck', mark: <StatusMark kind="stuck" size={size} silent /> }
    case 'status': return { title: of.name ?? statusName(of.kind), mark: <StatusMark kind={of.kind} size={size} silent /> }
    case 'who':
      return of.crew === null
        ? { title: 'Unclaimed', mark: <Icon name="nobody" size={size} /> }
        : { title: whoName(of.crew), mark: <Face name={of.crew} known={known} size={size + 2} /> }
    case 'cycle': {
      const team = known.teams.find((one) => one.cycle_choices?.some(([id]) => id === of.cycle))
      const cycle = team?.cycle_choices?.find(([id]) => id === of.cycle)
      return { title: cycle ? `${known.teams.length > 1 ? team?.prefix ?? '' : ''} Cycle ${String(cycle[1])}`.trim() : of.cycle === null ? 'No cycle' : `Unavailable cycle #${String(of.cycle)}`, mark: <Icon name="cycle" size={size} /> }
    }
    case 'estimate': return { title: of.size === null ? 'No estimate' : sizeIn(known, of.size), mark: <Icon name="number" size={size} /> }
    case 'project': {
      const project = known.projects.find(({ id }) => id === of.project)
      return { title: of.project === null ? 'No project' : (project?.name ?? 'Another project'), mark: <ProjectMark color={project?.color} size={size} /> }
    }
    case 'priority': return { title: priorityName(of.level), mark: <PriorityMark level={of.level} size={size - 1} silent /> }
    case 'labels': {
      const label = known.labels.find(({ id }) => id === of.label)
      return {
        title: of.label === null ? 'No label' : (label?.name ?? 'Another label'),
        mark: of.label === null ? <Icon name="tag" size={size} /> : <LabelDot color={label?.color} />,
      }
    }
    case 'own': return { title: of.name, mark: <Icon name="list" size={size} /> }
    case 'area': return { title: of.area ?? 'No area', mark: <Icon name="folder" size={size} /> }
    case 'parent': return { title: of.parent === null ? 'Not a part of another issue' : `Part of ${of.parent}`, mark: <Icon name="shape" size={size} /> }
    case 'nothing': return { title: 'All issues', mark: <Icon name="list" size={size} /> }
  }
}

// ---------- Flags ----------

/** The flag of this kind as the server sent it. Nothing for the one that the page adds itself. */
function sent(row: IssueRow, kind: FlagKind) {
  return row.flags.find((flag) => flagKind(flag) === kind)
}

function others(row: IssueRow, kind: 'blocked' | 'same_files'): readonly string[] {
  const flag = sent(row, kind)
  return flag === undefined ? [] : flagOthers(flag)
}

/** What a flag says on a row or a card: "Blocked by TST-21", "Quiet for 2 hr". */
export function FlagWords({ kind, row }: { kind: FlagKind; row: IssueRow }) {
  if (kind === 'running_quiet' && row.claim) return <span>Quiet for <Lasting since={row.claim.last_heard} /></span>
  if (kind === 'overdue' && row.due_on !== null) return <Overdue on={row.due_on} />
  return flagSaid(kind, row)
}

/** The same without what changes by the minute, for VoiceOver. */
export function flagSaid(kind: FlagKind, row: IssueRow): string {
  const flag = sent(row, kind)
  return flag === undefined ? flagName(kind) : flagWords(flag)
}

/** One sentence about a flag, as far as the row alone knows. */
export function flagWhy(kind: FlagKind, row: IssueRow, today: string): string {
  const who = row.claim ? whoName(row.claim.crew) : null
  switch (kind) {
    case 'stuck': return who === null ? 'Open the issue to see why it’s stuck.' : `Open the issue to see why ${who} is stuck.`
    case 'waiting_on_you': return 'Open the issue to answer a question.'
    case 'needs_your_check': return 'Review the work. Only you can accept it.'
    case 'needs_owner': return 'This issue is in review and unclaimed.'
    case 'running_quiet': return `${who ?? 'The agent'} may still be running. No recent activity.`
    case 'blocked': return `Finish ${listed(others(row, kind))} first.`
    case 'same_files': return `Work on ${listed(others(row, kind))} touches the same files.`
    case 'overdue': return `Due on ${dayInWords(row.due_on ?? '', today, 'plain')}.`
    case 'flagged': return 'You flagged this issue.'
  }
}

/** The name of the status that an issue has. */
export function statusOf({ team, status, status_kind }: IssueRow, { teams }: Known): string {
  return teams.find(({ prefix }) => prefix === team)?.statuses.find(({ id }) => id === status)?.name ?? statusName(status_kind)
}

/** How long an issue has been in its status, by days of the calendar. */
export function waited(since: number, today: string): string {
  const days = daysInStatus(since, today)
  if (days === 0) return 'Today'
  return days < 7 ? counted(days, 'day') : counted(Math.floor(days / 7), 'week')
}

export function waitedSaid({ status_since }: IssueRow, today: string): string {
  const time = waited(status_since, today)
  return time === 'Today' ? 'In this status since today' : `In this status for ${time}`
}

/** What VoiceOver says of a whole row or card. `snoozed`: that it is put away, where that shows.
    `waits`: how long it has been in its status, where that shows. */
export function rowSaid(row: IssueRow, known: Known, today: string, snoozed?: Snoozed, waits = false): string {
  const status = statusOf(row, known)
  const flags = flagsOf(row, today)
  return [
    row.id, row.title, status,
    snoozed && `snoozed ${untilWords(snoozed.until, new Date(`${today}T12:00`).getTime()).long}`,
    row.priority > 0 ? `${priorityName(row.priority)} priority` : null,
    ...flags.map((kind) => flagSaid(kind, row)),
    row.next_for && `Reserved for ${row.next_for.crew}`,
    row.claim && `${row.claim.kind === 'check' ? 'Being checked by' : 'Claimed by'} ${whoName(row.claim.crew)}`,
    waits && !snoozed && waitedSaid(row, today).replace('In', 'in'),
  ].filter(Boolean).join(', ')
}
