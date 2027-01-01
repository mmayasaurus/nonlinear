import { dayAt } from '../../parts/days.ts'
import type { Snapshot } from '../../wire/Snapshot.ts'

const HOUR = 60 * 60_000
const DAY = 24 * HOUR

/** How many hours and days the core keeps one backup for, before it keeps one for a month:
    `STAGES` in `crates/core/src/backup_keep.rs`. A test reads them there. */
export const KEPT = { hours: 24, days: 30 }

export type Often = 'hour' | 'day' | 'month'

export interface BackupGroup {
  often: Often
  /** The newest first. Never empty. */
  snapshots: Snapshot[]
}

/** The preview asks by time alone. The core can make numbered backups in the same second. */
export function backupAt(snapshots: readonly Snapshot[], asked: string) {
  const matches = snapshots.filter(({ at }) => String(at) === asked)
  return matches.length > 1 ? 'several' : matches[0]
}

/** The backups as the core keeps them: by the hour, by the day, by the month.

    The core keeps the newest of each of the 24 newest hours that have a backup, however old
    those are. Of what is older, one for each of the 30 newest days that have one, and of what
    is older than those, one for each month. So the groups can't go by how old a backup is: on
    a Mac that is on for three hours a day, the 24 hours are eight days. They go by how many
    hours and days have a backup, counted as the core counts them, in UTC. Everything younger
    than two days is kept as well, and stands with the hours. So does one from a clock that
    was wrong, and is later than now: it comes first. */
export function inGroups(snapshots: readonly Snapshot[], now: number): BackupGroup[] {
  const sorted = [...snapshots].sort((a, b) => b.at - a.at)
  const found: Record<Often, Snapshot[]> = { hour: [], day: [], month: [] }
  const [hours, days] = [new Set<number>(), new Set<number>()]
  for (const one of sorted) {
    const [hour, day] = [Math.floor(one.at / HOUR), Math.floor(one.at / DAY)]
    // Once the days have begun, nothing older is by the hour, also if its hour was counted.
    const isByHour = found.day.length === 0 && (now - one.at < 2 * DAY || hours.has(hour) || hours.size < KEPT.hours)
    if (isByHour) {
      hours.add(hour)
      found.hour.push(one)
    } else if (found.month.length === 0 && (days.has(day) || days.size < KEPT.days)) {
      days.add(day)
      found.day.push(one)
    } else found.month.push(one)
  }
  return (['hour', 'day', 'month'] as const)
    .filter((often) => found[often].length > 0)
    .map((often) => ({ often, snapshots: found[often] }))
}

/** Those that share their day, as the calendar here has it, with another one of these, by
    their folders. A line that only names the day couldn't be told from the other one, so
    these get their time as well. */
export function sharingADay(snapshots: readonly Snapshot[]): Set<string> {
  const ofDay = new Map<string, number>()
  for (const { at } of snapshots) ofDay.set(dayAt(at), (ofDay.get(dayAt(at)) ?? 0) + 1)
  return new Set(snapshots.filter(({ at }) => (ofDay.get(dayAt(at)) ?? 0) > 1).map(({ dir }) => dir))
}
