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

/** "2.1 GB", as the Finder counts: a thousand bytes are a KB. */
export function sizeInWords(bytes: number): string {
  const units = ['KB', 'MB', 'GB', 'TB']
  let size = bytes / 1000
  let unit = 0
  while (size >= 999.5 && unit < units.length - 1) {
    size /= 1000
    unit++
  }
  const digits = unit < 2 || size >= 100 ? 0 : 1
  return `${size.toLocaleString('en', { maximumFractionDigits: digits })} ${units[unit] ?? ''}`
}

/** "today, Friday and Thursday" */
export function listed(words: readonly string[]): string {
  if (words.length < 2) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`
}

/** "1 comment", "9 comments" */
export function counted(count: number, one: string, several = `${one}s`): string {
  return `${count.toLocaleString('en')} ${count === 1 ? one : several}`
}
