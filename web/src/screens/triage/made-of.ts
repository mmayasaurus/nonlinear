import type { Snoozed } from '../../wire/Snoozed.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { TriageNeed } from '../../wire/TriageNeed.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import type { TeamView } from '../../wire/TeamView.ts'

// The window combines the queue with team settings, drafts and suggestions.

/** What a team wants to know of an issue before it goes to To do. */
export type Need = TriageNeed | 'estimate'

export interface TriageSettings {
  /** The team has Triage. */
  on: boolean
  /** What agents file on their own waits here. */
  agents_wait: boolean
  /** Only taking an issue to To do asks for these. No other answer ever does. */
  needs: readonly Need[]
  /** Somebody of the crew who may sort it, too. */
  sorted_by: string | null
}

/** A team that has Triage. */
export interface TriageTeam {
  team: TeamView
  settings: TriageSettings
  /** Whether to ask if what agents find should wait here: it doesn't, and nobody has said yet
      that it may stay so. */
  isAsking: boolean
  /** The types that an issue of this team can have. */
  types: readonly string[]
  /** Where its rules are. Without it there is no button for them. */
  rulesHref?: string
}

/** The three answers that end the waiting. `to` is the name of a status of its team. */
export type TriageVerdict = { take: { to: string } } | { decline: { why: string } } | { duplicate: { of: string } }

/** All five. One that is put away or asked about comes back: at that day, which is one like
    "2026-12-31", or before that when somebody writes. Without a day only then. */
export type TriageAnswer = TriageVerdict | { put_away: Snoozed } | { ask_back: { question: string } }

/** An answer that was given here, for as long as the server doesn't have it. */
export interface SentAnswer {
  answer: TriageAnswer
  /** Once saved, wait for a view that includes this event. */
  savedAt?: number
  /** The server said no, in these words. Then it waits for an answer again. */
  refused?: string | undefined
}

export type SuggestedField = 'type' | 'project' | 'priority' | 'labels' | 'owners'

/** Why something is suggested. `similar`: Nonlinear counted it. So many of those that are most
    like it have the same, and these are all that were counted. `said`: somebody's own words. */
export type Why = { similar: { of: number; have: number; ids: readonly string[] } } | { said: string }

export interface Suggestion {
  /** Stays the same for as long as it is the same one. */
  id: string
  field: SuggestedField
  /** One value as the field has it: the number of a label, a name of the crew. */
  to: JsonValue
  why: Why
  /** Who of the crew suggests it. `null`: Nonlinear itself. */
  by: string | null
}

/** Takes a suggestion or turns it down. */
export interface Settle {
  id: string
  suggestion: string
  take: boolean
  changed?: string | number
  /** What stood in its field when the owner saw it, written as the `from` of every change. If
      something else stands there by now, the server says no and changes nothing. */
  from: JsonValue
}

/** An issue that waits in Triage. */
export interface InTriage
  extends Pick<IssueRow, 'id' | 'title' | 'type' | 'project' | 'labels' | 'priority' | 'owners' | 'outside' | 'created_at'>,
    Pick<IssueView, 'description' | 'estimate' | 'created_by' | 'creator_is_person' | 'done_means'> {
  /** The issue that whoever filed it had at that moment. */
  found_at: string | null
  /** It was put away, until this day or without one. */
  away: Snoozed | null
  /** The agent that sorts this one, beside the owner. */
  sorter?: string | undefined
  suggestions: readonly Suggestion[]
  /** The issues that it is linked to. */
  links: readonly Pick<IssueView['links'][number], 'kind' | 'issue'>[]
}
