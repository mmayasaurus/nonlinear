// What is suggested above the line to write in. All of it goes by facts that this window has
// already: no model is asked and nothing is sent. So it costs nothing and is there at once.

import type { ChatPage } from '../../wire/ChatPage.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

/** What a press does: the words go into the field, or a window opens that is there for it. */
export type SuggestionDoes = { words: string } | 'refresh' | 'other_model'

export interface Suggestion {
  id: string
  name: string
  does: SuggestionDoes
}

export const whens = [
  { id: 'half_full', name: 'The context is more than half full' },
  { id: 'uncommitted', name: 'This chat changed files that aren’t committed' },
  { id: 'untested', name: 'No tests have run since the code changed' },
  { id: 'plan_low', name: 'Less than 10% of the plan is left' },
  { id: 'always', name: 'Always' },
] as const
export type When = (typeof whens)[number]['id']

/** One of the owner's own: when it stands there, and the words that it writes. */
export interface OwnSuggestion { id: string; when: When; words: string }

export const ownSuggestions = (raw: JsonValue): OwnSuggestion[] =>
  (Array.isArray(raw) ? raw : []).flatMap((one) => {
    if (!one || typeof one !== 'object' || Array.isArray(one)) return []
    const { id, when, words } = one
    const known = whens.find((is) => is.id === when)
    return typeof id === 'string' && typeof words === 'string' && words.trim() !== '' && known ? [{ id, when: known.id, words }] : []
  })

/** In the order of the plan's table: what hinders most stands first. */
const ours: readonly (Suggestion & { when: When })[] = [
  { id: 'shorten', when: 'half_full', name: 'Refresh context…', does: 'refresh' },
  { id: 'commit', when: 'uncommitted', name: 'Commit and push', does: { words: 'Commit these changes and push them.' } },
  { id: 'test', when: 'untested', name: 'Run the tests', does: { words: 'Run the tests.' } },
  { id: 'account', when: 'plan_low', name: 'Go on with another model…', does: 'other_model' },
]
export const names: Readonly<Record<string, string>> = Object.fromEntries(ours.map(({ id, name }) => [id, name]))

const MOST = 3

export interface Facts {
  page: ChatPage
  /** How much of the plan is left, in percent, if anybody said. */
  left: number | undefined
  own: readonly OwnSuggestion[]
  hidden: readonly string[]
  /** What this chat can't do, whoever made it. */
  cannot: readonly Exclude<SuggestionDoes, object>[]
}

export function suggestionsFor({ page, left, own, hidden, cannot }: Facts): Suggestion[] {
  const { fill } = page
  const facts = page.chat.work?.facts
  const is: Record<When, boolean> = {
    half_full: fill?.used != null && !!fill.of && fill.used * 2 > fill.of,
    uncommitted: facts?.uncommitted ?? false,
    untested: facts?.untested ?? false,
    plan_low: left !== undefined && left < 10,
    always: true,
  }
  const mine = own.map(({ id, when, words }) => ({ id, when, name: words.split('\n')[0] ?? words, does: { words } }))
  return [...ours, ...mine]
    .filter(({ id, when, does }) => is[when] && !hidden.includes(id) && (typeof does === 'object' || !cannot.includes(does)))
    .slice(0, MOST)
    .map(({ id, name, does }) => ({ id, name, does }))
}
