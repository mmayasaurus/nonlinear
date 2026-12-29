import { dayInWords } from '../../parts/ago.tsx'
import { daysTo } from '../../parts/days.ts'
import { listed } from '../../parts/listed.ts'
import type { InTriage, Need, SentAnswer } from './made-of.ts'

/** The names of the two drafts that an issue can have here. */
export const WHY = 'triage why not'
export const QUESTION = 'triage question'

/** Whether an answer is on its way. Until the server says no, the issue doesn't wait any more. */
export const isGone = (sent: SentAnswer | undefined) => sent !== undefined && sent.refused === undefined

const numberOf = ({ id }: InTriage) => Number(id.slice(id.lastIndexOf('-') + 1))
const newestFirst = (a: InTriage, b: InTriage) => b.created_at - a.created_at || numberOf(b) - numberOf(a)
/** A day compares like any text, and no day comes after all of them. */
const dayOf = ({ away }: InTriage) => away?.until ?? '~'

/** What waits, in its groups. */
export function sortTriage(all: readonly InTriage[]) {
  const sorted = all.toSorted(newestFirst)
  const here = sorted.filter(({ away }) => away === null)
  return {
    found: here.filter(({ outside }) => !outside),
    outside: here.filter(({ outside }) => outside),
    away: sorted.filter(({ away }) => away !== null).sort((a, b) => (dayOf(a) < dayOf(b) ? -1 : dayOf(a) > dayOf(b) ? 1 : 0)),
  }
}

/** How many wait for the owner, on the page and beside its entry in the sidebar. */
export const countTriage = (all: readonly InTriage[], sent: Readonly<Record<string, SentAnswer>>) =>
  all.filter(({ id, away }) => away === null && !isGone(sent[id])).length

/** Which one comes after this one: the one below it, or at the end the one above. */
export function nextOf(keys: readonly string[], key: string): string | null {
  const at = keys.indexOf(key)
  return at < 0 ? null : (keys[at + 1] ?? keys[at - 1] ?? null)
}

const needs: Record<Need, { words: string; isMet: (issue: InTriage) => boolean }> = {
  type: { words: 'a type', isMet: ({ type }) => type !== null },
  project: { words: 'a project', isMet: ({ project }) => project !== null },
  priority: { words: 'a priority', isMet: ({ priority }) => priority !== 0 },
  estimate: { words: 'an estimate', isMet: ({ estimate }) => estimate !== null },
  done_means: { words: 'a line of “Done means”', isMet: ({ done_means: lines }) => lines.length > 0 },
}

/** What its team wants to know before it leaves, and nobody has said yet. */
export function missing(issue: InTriage, wanted: readonly Need[]): Need[] {
  return (Object.keys(needs) as Need[]).filter((need) => wanted.includes(need) && !needs[need].isMet(issue))
}

export function needsSays(id: string, lacks: readonly Need[]): string {
  return `Before ${id} can leave Triage, it needs ${listed(lacks.map((need) => needs[need].words))}.`
}

/** When one comes back, inside a sentence: "tomorrow", "on Monday", "on January 14". */
export function comesBack(until: string | null, today: string): string {
  if (until === null) return 'when somebody writes'
  const days = daysTo(until, today)
  if (days <= 0) return 'today'
  if (days === 1) return 'tomorrow'
  // Six days ahead a weekday can only mean one day.
  const [weekday = ''] = dayInWords(until, today, 'date').split(',')
  return `on ${days < 7 ? weekday : dayInWords(until, today, 'plain')}`
}

/** What stands beside "Put away". */
export function awaySays(away: readonly InTriage[], today: string): string {
  const count = String(away.length)
  const until = away[0]?.away?.until ?? null
  const when = comesBack(until, today)
  if (away.length === 1) return `${count}, comes back ${when}`
  return until === null ? `${count}, each comes back ${when}` : `${count}, the next comes back ${when}`
}
