import { dayInWords } from '../../parts/ago.tsx'
import { dayAt, daysTo, later } from '../../parts/days.ts'
import { listed } from '../../parts/listed.ts'
import type { Change } from '../../wire/Change.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { changedMeanwhile, type PlannedRow } from '../calendar/moves.ts'
import type { Group } from '../issues/arrange.ts'
import { finishes, isOverdue } from '../issues/flags.ts'

/** From which day to which something goes on. The last day counts: from the 14th to the 14th is
    one day. */
export interface Span {
  /** `null`: nobody knows. Then there is only a mark on the last day. */
  from: string | null
  /** `null` only if there is no date at all. */
  to: string | null
  /** Somebody plans to begin then, or somebody began. */
  begin: 'planned' | 'began' | 'none'
  /** It is due then, or was finished. `open`: neither, so it goes on to today. */
  end: 'due' | 'finished' | 'open'
}

export type Bar =
  /** `lateOnes`: how many of its issues are late. A folded project says so in their place. */
  | { kind: 'project'; id: string; project: ProjectView | null; span: Span; late: number; count: number; lateOnes: number }
  | { kind: 'issue'; id: string; row: PlannedRow; span: Span; late: number }
  /** The issues of a project that have no date at all. */
  | { kind: 'loose'; id: string; project: ProjectView | null; rows: PlannedRow[] }

/** The names of the lines that are no issue. */
export const projectKey = (id: number | null) => `project ${String(id ?? 'none')}`

type Planned = Pick<PlannedRow, 'due_on'> & Partial<Pick<PlannedRow, 'starts_on' | 'began_at' | 'finished_at'>>

/** What somebody planned counts before what happened. */
export function spanOf({ starts_on = null, due_on, began_at = null, finished_at = null }: Planned, today: string): Span {
  const from = starts_on ?? (began_at === null ? null : dayAt(began_at))
  const begin = starts_on !== null ? 'planned' : from !== null ? 'began' : 'none'
  const to = due_on ?? (finished_at === null ? null : dayAt(finished_at))
  if (to === null) return { from, to: from === null ? null : from > today ? from : today, begin, end: 'open' }
  return { from: from !== null && from > to ? to : from, to, begin, end: due_on !== null ? 'due' : 'finished' }
}

const isOver = ({ state }: ProjectView) => state === 'completed' || state === 'canceled'

/** The lines of the timeline: each project with its issues below it, in the order of the view.
    The issues without a date are one line at its end. */
export function bars(groups: readonly Group[], projects: readonly ProjectView[], today: string): Bar[] {
  const known = new Set(projects.map(({ id }) => id))
  const by = new Map<number | null, PlannedRow[]>()
  for (const { rows } of groups) {
    for (const row of rows) {
      // A project that nobody knows any more has no name here, but its issues are there.
      const project = row.project !== null && known.has(row.project) ? row.project : null
      const its = by.get(project)
      if (its) its.push(row)
      else by.set(project, [row])
    }
  }
  const ofProject = (project: ProjectView | null): Bar[] => {
    const id = project?.id ?? null
    const rows = by.get(id) ?? []
    const key = projectKey(id)
    const late = project?.due_on != null && !isOver(project) ? Math.max(0, daysTo(today, project.due_on)) : 0
    const lines: Bar[] = [{ kind: 'project', id: key, project, span: spanOf(project ?? { due_on: null }, today), late, count: rows.length, lateOnes: rows.filter((row) => isOverdue(row, today)).length }]
    const loose: PlannedRow[] = []
    for (const row of rows) {
      const span = spanOf(row, today)
      if (span.to === null) loose.push(row)
      else lines.push({ kind: 'issue', id: row.id, row, span, late: row.due_on !== null && isOverdue(row, today) ? daysTo(today, row.due_on) : 0 })
    }
    if (loose.length > 0) lines.push({ kind: 'loose', id: `${key} loose`, project, rows: loose })
    return lines
  }
  return [...projects.flatMap(ofProject), ...(by.has(null) ? ofProject(null) : [])]
}

/** The issues of no project are folded under this number. No project has it. */
export const NO_PROJECT = 0

/** The lines without those that are folded away. */
export function unfolded(all: readonly Bar[], folded: readonly number[]): Bar[] {
  const shown: Bar[] = []
  let isHidden = false
  for (const bar of all) {
    if (bar.kind === 'project') isHidden = folded.includes(bar.project?.id ?? NO_PROJECT)
    if (bar.kind === 'project' || !isHidden) shown.push(bar)
  }
  return shown
}

/** Whether a drag moves the whole bar, or only its end. */
export type Which = 'all' | 'end'

/** What can be moved: what somebody planned. What happened can't. */
export function movable({ begin, end }: Span): { start: boolean; end: boolean; all: boolean } {
  const start = begin === 'planned'
  return { start, end: end === 'due' || (end === 'open' && begin !== 'none'), all: start || end === 'due' }
}

/** Where it is after so many days. The end stops at the beginning, and an open end follows today
    or a later start without turning into a due date. */
export function shiftedSpan(span: Span, days: number, which: Which, today: string): Span {
  const { from, to, begin, end } = span
  const can = movable(span)
  if (to === null || !(which === 'end' ? can.end : can.all)) return span
  if (which === 'all' && can.start) {
    const moved = from === null ? null : later(from, { days })
    const nextFrom = end === 'finished' && moved !== null && moved > to ? to : moved
    const nextTo = end === 'due' ? later(to, { days }) : end === 'open' && nextFrom !== null ? (nextFrom > today ? nextFrom : today) : to
    return { from: nextFrom, to: nextTo, begin, end }
  }
  const moved = later(to, { days })
  return { from, to: from !== null && moved < from ? from : moved, begin, end: 'due' }
}

/** Both dates are there, and the due one is before the start. Only one's own doing elsewhere, or
    an agent's, can bring that about. The bar is one day then, on the due date. */
export function isUpsideDown({ starts_on = null, due_on }: Planned): boolean {
  return starts_on !== null && due_on !== null && due_on < starts_on
}

/** Where only the end moves, whether it would still be before the start then. */
function endsTooEarly({ starts_on = null, due_on }: Planned, now: Span, which: Which): boolean {
  return which === 'end' && isUpsideDown({ starts_on, due_on }) && now.to !== null && isUpsideDown({ starts_on, due_on: now.to })
}

/** Why nothing moves, in words. `null` if something does, or if nobody asked for anything. */
export function whyNot(what: PlannedRow | ProjectView, days: number, which: Which, today: string): string | null {
  const before = spanOf(what, today)
  if (!movable(before)[which]) return 'It has no date there that can be moved.'
  const now = shiftedSpan(before, days, which, today)
  const name = 'title' in what ? what.id : what.name
  const day = (on: string | null | undefined) => dayInWords(on ?? '', today, 'plain')
  if (endsTooEarly(what, now, which)) return `${name} would be due ${day(now.to)}, before it starts on ${day(what.starts_on)}, so nothing was moved.`
  if (days < 0 && which === 'end' && before.from !== null && before.to === before.from) return `${name} ends on the day it begins, so its end can’t go back any further.`
  return null
}

/** The change that moves an issue or a project, or `null` if nothing moves. An end that would be
    before the start is never sent. */
export function shifted(what: PlannedRow | ProjectView, days: number, which: Which, today: string): Edit | null {
  const before = spanOf(what, today)
  const now = shiftedSpan(before, days, which, today)
  if (endsTooEarly(what, now, which)) return null
  const start: Change[] = before.begin === 'planned' && now.from !== before.from ? [{ field: 'starts_on', from: what.starts_on ?? null, to: now.from }] : []
  const due: Change[] = now.end === 'due' && now.to !== what.due_on ? [{ field: 'due_on', from: what.due_on, to: now.to }] : []
  // An end that is only drawn at today isn't a date yet. Where it doesn't move, it stays none.
  if (days === 0 || (start.length === 0 && due.length === 0)) return null
  return {
    what: 'title' in what ? { issue: what.id } : { project: what.id },
    // The core makes them in this order, and an end is never before its beginning.
    changes: days > 0 ? [...due, ...start] : [...start, ...due],
  }
}

/** Whether the issue or project changed while it was held, so nothing moves. */
export function barChanged(
  before: PlannedRow | ProjectView,
  now: PlannedRow | ProjectView | undefined,
  visible?: ReadonlySet<string>,
): string | null {
  if ('title' in before) {
    const current = now && 'title' in now ? now : undefined
    const why = changedMeanwhile([before], current ? [current] : [], visible ? { inView: visible } : undefined)
    if (why !== null || !current) return why
    const dayOf = (at: number | null | undefined) => (at == null ? null : dayAt(at))
    const beganChanged = (before.starts_on ?? null) === null && dayOf(current.began_at) !== dayOf(before.began_at)
    const finishedChanged = before.due_on === null && dayOf(current.finished_at) !== dayOf(before.finished_at)
    if (beganChanged || finishedChanged) return `Somebody else changed the dates of ${before.id} meanwhile, so nothing was moved.`
    return null
  }
  const current = now && !('title' in now) ? now : undefined
  if (!current) return `${before.name} isn’t here any more, so nothing was moved.`
  const state =
    current.state === before.state
      ? null
      : current.state === 'completed'
        ? `${before.name} was finished meanwhile`
        : current.state === 'canceled'
          ? `${before.name} was canceled meanwhile`
          : null
  const dates =
    current.starts_on !== before.starts_on || current.due_on !== before.due_on
      ? `somebody else changed the dates of ${before.name} meanwhile`
      : null
  const reasons = [state, dates].filter((one): one is string => one !== null)
  if (reasons.length === 0) return null
  const said = `${listed(reasons)}, so nothing was moved.`
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}`
}

/** How many of these begin before the project does, or end after it. */
export function outside(project: Planned, rows: readonly PlannedRow[], today: string): number {
  const { starts_on = null, due_on } = project
  return rows.filter((row) => {
    if (finishes(row.status_kind)) return false
    const { from, to } = spanOf(row, today)
    if (to === null) return false
    return (starts_on !== null && (from ?? to) < starts_on) || (due_on !== null && to > due_on)
  }).length
}

/** "January 14 to 18", "December 28 to January 4" */
export function spanSaid(from: string, to: string, today: string): string {
  const [one, other] = [dayInWords(from, today, 'plain'), dayInWords(to, today, 'plain')]
  if (from === to) return one
  const isSame = from.slice(0, 7) === to.slice(0, 7) && !other.includes(',')
  return `${one} to ${isSame ? (other.split(' ')[1] ?? other) : other}`
}
