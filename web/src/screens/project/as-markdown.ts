import { dayInWords } from '../../parts/ago.tsx'
import type { Facts, Health, Milestone } from '../planning/made-of.ts'
import { counted, healthName, hours, lateWords } from '../planning/words.ts'

interface OneUpdate {
  project: string
  /** The day of the update. */
  day: string
  /** Counted since this day. `null`: from the beginning. */
  since: string | null
  health: Health | null
  /** The milestones whose day has gone by. */
  behind: readonly Milestone[]
  text: string
  facts: Facts
}

/** An update as text for somewhere else: what somebody said, the words, and what was counted. Its
    days are dates, because nobody knows when it will be read. */
export function asMarkdown({ project, day, since, health, behind, text, facts }: OneUpdate): string {
  const on = dayInWords(day, day, 'plain')
  const steps = behind.map((step) => `The milestone ${step.name} ${lateWords(step, day, 'date')}`)
  return [
    `## ${project}: update for ${on}`,
    health === null ? '' : `**${healthName(health)}**`,
    ...steps,
    text.trim(),
    `### Counted by Nonlinear${since === null ? '' : ` since ${dayInWords(since, day, 'plain')}`}`,
    [
      ...counted(facts).map(({ issues, what }) => `- ${String(issues.length)} ${what}${issues.length === 0 ? '' : `: ${issues.join(', ')}`}`),
      ...(hours(facts.worked ?? 0) === '' ? [] : [`- ${hours(facts.worked ?? 0)}`]),
    ].join('\n'),
  ].filter((part) => part !== '').join('\n\n') + '\n'
}
