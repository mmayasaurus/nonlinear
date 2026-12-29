// What the core and the server will give for a project's orchestrator, in the forms that the plan of
// stage 6 names, and written as `web/src/wire/` writes them. Once `crates/wire/` has the same, its
// types take the place of these, and nothing else in this folder has to change.

import type { AskView } from '../../wire/AskView.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { NewIssue } from '../../wire/NewIssue.ts'
import type { Tuning } from '../../wire/Tuning.ts'

/** Who leads a project. `shown_name`: what it is called in this project only. */
export interface Orchestrator {
  project: number
  crew: number
  shown_name: string | null
  face: string | null
  model: string | null
  tuning: Tuning
}

// ---------------------------------------------------------------- What it says something about

/** An issue as it is now, and since when it is stuck. */
export type LiveIssue = IssueRow & { stuck_since?: number | null }

/** One change, as the history has it. `column`: for its place, the name of the column. */
export type DidLine = HistoryLine & { column?: string | null }

/** What one of its runs changed, in one thing. Nonlinear writes it from the history, never from
    what the model said. */
export interface Did {
  /** The issue's ID, or `null` for the goal. */
  issue: string | null
  at: number
  /** Those that one call made have the same `step`, and go back together. */
  lines: DidLine[]
}

/** What it did beside talking: read something, started somebody. `href`: what it is about. */
export interface StepLine {
  key: string
  does: 'read' | 'started' | 'sent_back' | 'asked' | 'checked'
  text: string
  at: number
  href: string | null
}

/** What stands below one message. */
export interface Below {
  /** The issues that it speaks of, by their IDs. */
  issues?: readonly string[]
  steps?: readonly StepLine[]
  did?: readonly Did[]
  offers?: readonly OfferView[]
  asks?: readonly AskView[]
}
/** By the number of the message. */
export type BelowAll = Readonly<Record<number, Below>>

// ---------------------------------------------------------------- What it offers

/** A closed list. Nothing in it starts anybody. */
export type Offered =
  | { trash: { issue: string } }
  | { give_to: { issue: string; crew: number } }
  | { end_claim: { issue: string } }
  | { mark_done: { issue: string } }
  | { make_issues: { issues: NewIssue[] } }
  | { new_goal: { text: string; done_means: string[] } }

/** Nonlinear writes these, never the model. */
export interface OfferWords {
  button: string
  says: string
}

export type OfferState =
  | 'open'
  | 'taken'
  | 'left'
  /** Why it is over: another one came, its time has gone, or its thing has. */
  | { over: string }

export interface OfferView {
  id: number
  what: Offered
  /** The title of the issue, if it is about one. */
  title: string | null
  words: OfferWords
  /** The orchestrator's own words. */
  why: string
  state: OfferState
}

/** One thing to do that was found in the owner's notes. */
export interface FoundInNotes {
  key: string
  title: string
  /** The sentence that it comes from, as the owner wrote it. */
  sentence: string
  /** Issues that say the same, the likeliest first. */
  like: readonly { id: string; href: string }[]
  /** Its sentence was an order. Nothing of that is done: it only becomes an issue. */
  was_order: 'delete' | 'else' | null
}

/** An `Offered::MakeIssues` with what the page needs to show it. */
export interface NotesView {
  offer: number
  found: readonly FoundInNotes[]
  /** So many more were found than the setting allows. */
  left_out: number
  /** What the status is called in which they begin. */
  status: string
}

/** What the owner made of the list: only what is ticked, with the titles as they are now. */
export type NotesTaken = readonly { key: string; title: string }[]

// ---------------------------------------------------------------- A goal and its plan

/** The owner's own words from the chat, never the orchestrator's. */
export interface WishView {
  said: number
  text: string
  at: number
}

export interface GoalView {
  id: number
  text: string
  done_means: readonly { id: number; text: string }[]
  wishes: readonly WishView[]
  state: 'draft' | 'waits_for_yes' | 'running' | 'paused' | 'stopped' | 'waits_for_you' | 'finished'
}

/** One issue of a plan. Before the yes it is no issue yet. */
export interface PieceView {
  key: string
  title: string
  done_means: readonly string[]
  /** The keys of those that come before it. */
  after: readonly string[]
  /** The number of whoever does it. */
  who: number
}

export interface PlanView {
  goal: number
  version: number
  pieces: readonly PieceView[]
  /** So many work at the same time at most. `null`: no limit. */
  at_once: number | null
  /** Whether anything in it costs money beyond the plans. */
  costs_money: boolean
  /** Of the accounts in it, the one with the least left, in percent. */
  least: { account: string; left: number; window: string } | null
}

export type RunState =
  | { works: { since: number } }
  | { stuck: { since: number; says: string | null } }
  | { being_checked: { since: number } }
  | { rests: { until: number | null } }
  | 'waits_for_merge'
  | { next: { blocked_by: readonly string[] } }
  | { proven: { at: number } }

/** One issue of a plan that runs. */
export interface RunningPiece {
  issue: string
  title: string
  /** Its status, as `status_kind` of a row. */
  status_kind: string
  who: number
  /** What it runs on. */
  model: string
  /** Which try this is, from 1 on. */
  tries: number
  /** One more word about it: "264 issues in the copy". */
  note: string | null
  state: RunState
  /** Its chat while it works, and else the issue. */
  href: string
}
