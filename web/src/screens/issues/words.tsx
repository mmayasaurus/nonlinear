import type { ReactElement } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { flagName, LabelDot, PriorityMark, priorityName, ProjectMark, StatusMark, statusName, type FlagKind } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { dayInWords, Lasting, Overdue } from '../../parts/ago.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { GroupOf } from './arrange.ts'
import { flagsOf } from './flags.ts'
import type { Known } from './view.ts'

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

/** "one", "one and two", "one, two and three" */
export function listed(words: readonly string[], and = 'and'): string {
  if (words.length < 2) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} ${and} ${words.at(-1) ?? ''}`
}

// ---------- Groups ----------

/** The head of a group: its words, and the mark before them. */
export function groupHead(of: GroupOf, known: Known, size = 18): { title: string; mark: ReactElement } {
  switch (of.by) {
    case 'stuck': return { title: 'Stuck', mark: <StatusMark kind="stuck" size={size} silent /> }
    case 'status': return { title: of.name ?? statusName(of.kind), mark: <StatusMark kind={of.kind} size={size} silent /> }
    case 'who':
      return of.crew === null
        ? { title: 'Nobody has it', mark: <Icon name="nobody" size={size} /> }
        : { title: whoName(of.crew), mark: <Face name={of.crew} known={known} size={size + 2} /> }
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
    case 'area': return { title: of.area ?? 'No area', mark: <Icon name="folder" size={size} /> }
    case 'parent': return { title: of.parent === null ? 'Not a part of another issue' : `Part of ${of.parent}`, mark: <Icon name="shape" size={size} /> }
    case 'nothing': return { title: 'All issues', mark: <Icon name="list" size={size} /> }
  }
}

// ---------- Flags ----------

function others(row: IssueRow, kind: 'blocked' | 'same_files'): string[] {
  for (const flag of row.flags) {
    if (typeof flag === 'object') {
      if (kind === 'blocked' && 'blocked' in flag) return flag.blocked.by
      if (kind === 'same_files' && 'same_files' in flag) return flag.same_files.with
    }
  }
  return []
}

function beside(first: string, ids: readonly string[]): string {
  return ids.length === 1 && ids[0] !== undefined ? `${first} ${ids[0]}` : `${first} ${issues(ids.length)}`
}

/** What a flag says on a row or a card: "Blocked by TST-21", "Quiet for 2 hr". */
export function FlagWords({ kind, row }: { kind: FlagKind; row: IssueRow }) {
  if (kind === 'running_quiet' && row.claim) return <span>Quiet for <Lasting since={row.claim.last_heard} /></span>
  if (kind === 'overdue' && row.due_on !== null) return <Overdue on={row.due_on} />
  return flagSaid(kind, row)
}

/** The same without what changes by the minute, for VoiceOver. */
export function flagSaid(kind: FlagKind, row: IssueRow): string {
  if (kind === 'blocked') return beside('Blocked by', others(row, kind))
  if (kind === 'same_files') return beside('Same files as', others(row, kind))
  return flagName(kind)
}

/** One sentence about a flag, as far as the row alone knows. */
export function flagWhy(kind: FlagKind, row: IssueRow, today: string): string {
  const who = row.claim ? whoName(row.claim.crew) : null
  switch (kind) {
    case 'stuck': return who === null ? 'Open it to read why.' : `${who} has it. Open it to read why.`
    case 'waiting_on_you': return 'Somebody asks you something. Open it to answer.'
    case 'needs_your_check': return 'Its work is finished. Only you can accept it.'
    case 'needs_owner': return 'It is in review, and nobody has it.'
    case 'running_quiet': return `${who ?? 'Its agent'} may still be running, but nothing has moved since.`
    case 'blocked': return `First ${listed(others(row, kind))} has to be finished.`
    case 'same_files': return `Work on ${listed(others(row, kind))} touches the same files.`
    case 'overdue': return `It was due on ${dayInWords(row.due_on ?? '', today, 'plain')}.`
    case 'flagged': return 'You put this on it.'
  }
}

/** The name of the status that an issue has. */
export function statusOf({ team, status, status_kind }: IssueRow, { teams }: Known): string {
  return teams.find(({ prefix }) => prefix === team)?.statuses.find(({ id }) => id === status)?.name ?? statusName(status_kind)
}

/** What VoiceOver says of a whole row or card. */
export function rowSaid(row: IssueRow, known: Known, today: string): string {
  const status = statusOf(row, known)
  const flags = flagsOf(row, today)
  return [
    row.id, row.title, status,
    row.priority > 0 ? `${priorityName(row.priority)} priority` : null,
    ...flags.map((kind) => flagSaid(kind, row)),
    row.claim && `${whoName(row.claim.crew)} ${row.claim.kind === 'check' ? 'checks it' : 'has it'}`,
  ].filter(Boolean).join(', ')
}
