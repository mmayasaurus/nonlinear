import { dayInWords, when } from '../../parts/ago.tsx'
import { dayAt, daysTo } from '../../parts/days.ts'
import { listed } from '../../parts/listed.ts'
import type { InTriage, Need, SentAnswer } from './made-of.ts'
import { TAKE } from './taking.ts'

/** The names of the two drafts that an issue can have here. */
export const WHY = 'triage why not'
export const QUESTION = 'triage question'
export const draftPlaces: Record<string, string> = { [WHY]: 'why you decline', [QUESTION]: 'a question about', [TAKE]: 'what you chose for' }
export const isTriageDraft = ({ name, text }: { name: string; text: string }) => Object.hasOwn(draftPlaces, name) && text.trim() !== ''

/** Whether an answer is on its way. Until the server says no, the issue doesn't wait any more. */
export const isGone = (sent: SentAnswer | undefined) => sent !== undefined && sent.refused === undefined

const numberOf = ({ id }: InTriage) => Number(id.slice(id.lastIndexOf('-') + 1))
const newestFirst = (a: InTriage, b: InTriage) => b.created_at - a.created_at || numberOf(b) - numberOf(a)
// Local dates start at midnight. An issue with no date comes last.
const dayOf = ({ away }: InTriage) => away?.until_ms === undefined ? (away?.until ?? '~') : dayAt(away.until_ms)

/** What waits, in its groups. */
export function sortTriage(all: readonly InTriage[]) {
  const sorted = all.toSorted(newestFirst)
  const here = sorted.filter(({ away }) => away === null)
  return {
    found: here.filter(({ outside }) => !outside),
    outside: here.filter(({ outside }) => outside),
    away: sorted.filter(({ away }) => away !== null).sort((a, b) => (dayOf(a) < dayOf(b) ? -1 : dayOf(a) > dayOf(b) ? 1 : (a.away?.until_ms ?? 0) - (b.away?.until_ms ?? 0))),
  }
}

/** Whether an issue is of this team, by its ID. */
export const isOf = (id: string, { prefix }: { prefix: string }) => id.slice(0, id.lastIndexOf('-')) === prefix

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
  done_means: { words: 'a requirement under “Done means”', isMet: ({ done_means: lines }) => lines.length > 0 },
}

/** What its team wants to know before it goes to To do, and nobody has said yet. */
export function missing(issue: InTriage, wanted: readonly Need[]): Need[] {
  return (Object.keys(needs) as Need[]).filter((need) => wanted.includes(need) && !needs[need].isMet(issue))
}

export function wantsSays(to: string, lacks: readonly Need[]): string {
  return `Before moving this issue to ${to}, add ${listed(lacks.map((need) => needs[need].words))}.`
}

/** On which day one comes back, inside a sentence: "tomorrow", "on Monday", "on January 14". */
export function onDay(until: string, today: string): string {
  const days = daysTo(until, today)
  if (days <= 0) return 'today'
  if (days === 1) return 'tomorrow'
  // Six days ahead a weekday can only mean one day.
  const [weekday = ''] = dayInWords(until, today, 'date').split(',')
  return `on ${days < 7 ? weekday : dayInWords(until, today, 'plain')}`
}

/** For how long one is put away: "comes back on Monday". One that was asked about has no day. */
export function comesBack(until: string | number | null, today: string): string {
  if (typeof until === 'number') return `comes back ${onDay(dayAt(until), today)} at ${when(until, until, 'time')}`
  return until === null ? 'until the next update' : `comes back ${onDay(until, today)}`
}

/** What stands beside "Put away". */
export function awaySays(away: readonly InTriage[], today: string): string {
  const count = String(away.length)
  const first = away[0]?.away
  const until = first?.until_ms ?? first?.until ?? null
  if (away.length === 1) return `${count}, ${comesBack(until, today)}`
  return until === null ? `${count}, each ${comesBack(until, today)}` : `${count}, the next ${comesBack(until, today)}`
}
