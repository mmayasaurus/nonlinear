import type { Snapshot } from '../../wire/Snapshot.ts'

const HOUR = 60 * 60_000
const DAY = 24 * HOUR

export type Often = 'hour' | 'day' | 'month'

export interface BackupGroup {
  often: Often
  /** The newest first. Never empty. */
  snapshots: Snapshot[]
}

/** The backups as the core keeps them: all of the last two days, then one for each of about
    thirty days, then one for each month. One from a clock that was wrong, and is later than
    now, stands first. */
export function inGroups(snapshots: readonly Snapshot[], now: number): BackupGroup[] {
  const found: Record<Often, Snapshot[]> = { hour: [], day: [], month: [] }
  for (const one of [...snapshots].sort((a, b) => b.at - a.at)) {
    const age = now - one.at
    found[age < 2 * DAY ? 'hour' : age < 33 * DAY ? 'day' : 'month'].push(one)
  }
  return (['hour', 'day', 'month'] as const)
    .filter((often) => found[often].length > 0)
    .map((often) => ({ often, snapshots: found[often] }))
}
