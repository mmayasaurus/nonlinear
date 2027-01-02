// How amounts and lists are said, the same on every screen.

import type { TeamView } from '../../wire/TeamView.ts'

/** "2.1 GB", "3.1 MB" and "48 MB", as the Finder counts: a thousand bytes are a KB. */
export function sizeInWords(bytes: number): string {
  const units = ['KB', 'MB', 'GB', 'TB']
  let size = bytes / 1000
  let unit = 0
  while (size >= 999.5 && unit < units.length - 1) {
    size /= 1000
    unit++
  }
  const digits = unit === 0 || size >= (unit === 1 ? 10 : 100) ? 0 : 1
  return `${size.toLocaleString('en', { maximumFractionDigits: digits })} ${units[unit] ?? ''}`
}

/** "1 comment", "9 comments" */
export function counted(count: number, one: string, several = `${one}s`): string {
  return `${count.toLocaleString('en')} ${count === 1 ? one : several}`
}

/** A type of issue as the window writes it: agents say "bug", and a value stands there as "Bug". */
export const typeName = (type: string): string => type.charAt(0).toUpperCase() + type.slice(1)

/** What an issue can be, as `non` names it. */
const usualTypes = ['bug', 'feature', 'chore', 'docs']

/** The types that somebody can choose: the usual ones, those that these teams have rules for, and
    what an issue has already. */
export function typesOf(teams: readonly Pick<TeamView, 'proof_rules'>[], rows: readonly { type: string | null }[]): string[] {
  const ruled = teams.flatMap(({ proof_rules: rules }) => Object.keys(rules)).filter((one) => one !== '*')
  return [...new Set([...usualTypes, ...ruled, ...rows.flatMap(({ type }) => type ?? [])])]
}
