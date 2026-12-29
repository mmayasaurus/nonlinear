import { dayInWords } from '../../parts/ago.tsx'
import { daysTo, later } from '../../parts/days.ts'
import { few, listed } from '../../parts/listed.ts'
import type { Change } from '../../wire/Change.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { finishes } from '../issues/flags.ts'

/** An issue with what the core will say about its beginning. Until it does, these are left out. */
export type PlannedRow = IssueRow & {
  /** The day on which somebody plans to begin, such as `2026-12-31`. */
  starts_on?: string | null
  /** When somebody did begin. */
  began_at?: number | null
}

export interface Move {
  /** All of them go in one step. */
  edits: Edit[]
  /** The IDs of those that stay as they are, and why: they have a date, or they have none. */
  out: string[]
  outAs: 'has one' | 'has none'
  /** Those that would be due before they begin. */
  early: { row: PlannedRow; starts_on: string; due: string }[]
  /** The same edits, with a new start for each of those. */
  withStarts: Edit[]
  /** The day of the one that is held, or `null` if the dates were taken away. */
  day: string | null
  /** By how many days the dates move, if they had any before. */
  by: number | null
}

/** What changes if some issues are put on a day, or if their dates are taken away. The one that
    is held decides: if it has a date, all that have one move by the same number of days. If it
    has none, all without one get this day. */
export function toDay(rows: readonly PlannedRow[], held: PlannedRow, day: string | null): Move {
  const by = day === null || held.due_on === null ? null : daysTo(day, held.due_on)
  const outAs = held.due_on === null ? 'has one' : 'has none'
  const move: Move = { edits: [], out: [], outAs, early: [], withStarts: [], day, by }
  for (const row of rows) {
    const { due_on, starts_on = null } = row
    let due: string | null = null
    if (day !== null) {
      if ((due_on === null) !== (held.due_on === null)) {
        move.out.push(row.id)
        continue
      }
      due = due_on === null || by === null ? day : later(due_on, { days: by })
    }
    if (due === due_on) continue
    const change: Change = { field: 'due_on', from: due_on, to: due }
    const edit = (...changes: Change[]): Edit => ({ what: { issue: row.id }, changes })
    move.edits.push(edit(change))
    if (due === null || starts_on === null || due >= starts_on) {
      move.withStarts.push(edit(change))
      continue
    }
    move.early.push({ row, starts_on, due })
    const start = by === null ? due : later(starts_on, { days: by })
    // First the start. The other way around the end would be before it for a moment.
    move.withStarts.push(edit({ field: 'starts_on', from: starts_on, to: start > due ? due : start }, change))
  }
  return move
}

/** Where they stand now, in words, also for whoever can't see it. */
export function moveSaid({ edits, out, outAs, day, by }: Move, today: string): string {
  const ids = edits.flatMap(({ what }) => ('issue' in what ? [what.issue] : []))
  const [one] = ids
  const who = ids.length === 1 && one !== undefined ? one : `${String(ids.length)} issues`
  const [is, has] = ids.length === 1 ? ['is', 'has'] : ['are', 'have']
  const days = by === null ? '' : `${String(Math.abs(by))} ${Math.abs(by) === 1 ? 'day' : 'days'}`
  let said: string
  if (ids.length === 0) said = 'Nothing was moved.'
  else if (day === null) said = `${who} ${has} no due date now.`
  else if (ids.length > 1 && by !== null) said = `${who} ${is} due ${days} ${by > 0 ? 'later' : 'earlier'} now.`
  else said = `${who} ${is} due ${dayInWords(day, today, 'date')} now.`
  if (out.length === 0) return said
  const alone = out.length === 1
  const why = outAs === 'has one' ? `${alone ? 'has a date' : 'have dates'} already` : `${alone ? 'has' : 'have'} no date`
  return `${said} ${few(out)} ${why}, so ${alone ? 'it stayed as it was' : 'they stayed as they were'}.`
}

/** Agents go on working while somebody holds an issue or looks for a day. If one of these is
    finished by now, is gone, left the view or the selection, or has other dates, nothing moves,
    and this says why. */
export function changedMeanwhile(
  before: readonly PlannedRow[],
  now: readonly PlannedRow[],
  seen?: { inView: ReadonlySet<string>; chosen?: ReadonlySet<string> | undefined },
): string | null {
  const there = new Map(now.map((row) => [row.id, row]))
  const which = (is: (row: PlannedRow, then: PlannedRow) => boolean) =>
    before.flatMap((then) => {
      const row = there.get(then.id)
      return row && is(row, then) ? [then.id] : []
    })
  const were = (ids: readonly string[], one: string, several: string) => `${few(ids)} ${ids.length === 1 ? one : several}`
  const gone = before.flatMap(({ id }) => (there.has(id) ? [] : [id]))
  const finished = which((row, then) => finishes(row.status_kind) && !finishes(then.status_kind))
  const moved = which((row, then) => row.due_on !== then.due_on || (row.starts_on ?? null) !== (then.starts_on ?? null))
  const told = new Set([...gone, ...finished, ...moved])
  const unseen = seen ? before.flatMap(({ id }) => (!told.has(id) && !seen.inView.has(id) ? [id] : [])) : []
  const unchosen = seen?.chosen ? before.flatMap(({ id }) => (!told.has(id) && seen.inView.has(id) && !seen.chosen?.has(id) ? [id] : [])) : []
  const reasons = [
    finished.length > 0 && `${were(finished, 'was', 'were')} finished meanwhile`,
    gone.length > 0 && `${were(gone, 'isn’t', 'aren’t')} here any more`,
    unseen.length > 0 && `${were(unseen, 'isn’t', 'aren’t')} in sight any more`,
    unchosen.length > 0 && `${were(unchosen, 'isn’t', 'aren’t')} chosen any more`,
    moved.length > 0 && `somebody else changed the dates of ${few(moved)} meanwhile`,
  ].filter((one) => one !== false)
  if (reasons.length === 0) return null
  const said = `${listed(reasons)}, so nothing was moved.`
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}`
}
