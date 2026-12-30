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

/** What happened, for its mark. */
export type Does =
  | 'read' | 'started' | 'sent_back' | 'asked' | 'checked' | 'merged' | 'held' | 'paused' | 'stopped' | 'said_yes' | 'wrote_plan'

/** What it did beside talking: read something, started somebody. `href`: what it is about. */
export interface StepLine {
  key: string
  does: Does
  /** Nonlinear's own sentence. */
  text: string
  at: number
  href: string | null
}

/** Somebody rests because an allowance is used up. Nonlinear says that, not the orchestrator. */
export interface RestLine {
  key: string
  /** The name of whoever rests. */
  who: string
  /** `null`: nobody knows. */
  until: number | null
  /** Which allowance, as a whole sentence of Nonlinear's. */
  why: string
  /** The issue that it keeps meanwhile. */
  issue: string | null
}

/** What stands below one message. */
export interface Below {
  rests?: readonly RestLine[]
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
  /** The orchestrator's proposal. The owner can write another one. */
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
  /** The owner's words, or what they took over from a proposal. */
  text: string
  done_means: readonly { id: number; text: string }[]
  wishes: readonly WishView[]
  state: 'draft' | 'waits_for_yes' | 'running' | 'paused' | 'stopped' | 'waits_for_you' | 'finished'
  /** When the owner paused it. */
  paused_at?: number | null
  /** What the stop did, from the moment on in which it was pressed. */
  stopped?: StoppedView | null
}

/** Who does something in a plan: the number of somebody in the crew, or the owner. */
export type Doer = number | 'owner'

/** One issue of a plan. Before the yes it is no issue yet. */
export interface PieceView {
  key: string
  /** The orchestrator writes the title and the lines, as those of an issue. */
  title: string
  done_means: readonly string[]
  /** The keys of those that come before it. */
  after: readonly string[]
  who: Doer
  /** Never whoever does it. The team's setting "Who checks an agent's work" says who it may be: the
      core finds the line that counts, and no page does. `null`: only the checks that a program does. */
  checked_by?: Doer | null
}

/** One difference from the plan that the owner said yes to. */
export interface PlanChange {
  key: string
  /** The title of the step. */
  title: string
  /** The orchestrator's own words. */
  why: string
  what:
    | { new_step: { who: Doer; checked_by: Doer | null; done_means: readonly string[] } }
    | { who: { was: Doer; now: Doer } }
    | { done_means: { was: string; now: string } }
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

/** What a yes covers, in one repository. */
export interface Covers {
  /** `null`: no limit. */
  at_once: number | null
  /** What an agent may do without asking. */
  free: 'asks_all' | 'in_its_copy' | 'everything'
  /** Where its programs may get something on the internet. */
  addresses: readonly string[]
  merge: 'owner_presses' | 'by_itself'
  /** Whether it answers comments of programs on its own pull requests. */
  answers: boolean
  /** `null`: until the goal is done. */
  yes_days: number | null
}

/** A plan as the frame shows it in which the yes is given. The seal is over everything in it. */
export interface PlanShown {
  goal: GoalView
  plan: PlanView
  seal: string
  covers: Covers
  /** The command that gets a new copy of the code ready. */
  ready: string | null
  /** What similar plans used, in percent of one week. */
  used: { steps: number; percent: number } | null
}

export type RunState =
  | { works: { since: number } }
  /** `says`: a few words of Nonlinear's, never of a model's: they stand there without quotation
      marks. */
  | { stuck: { since: number; says: string | null } }
  | { being_checked: { since: number } }
  | { rests: { until: number | null } }
  | 'waits_for_merge'
  /** It is proven, and nothing is merged while the main branch fails. */
  | 'waits_for_main'
  /** `doing`: in the middle of what. Nonlinear says so, by what the program was doing last. */
  | { stopped: { doing: string | null } }
  | { next: { blocked_by: readonly string[] } }
  | { proven: { at: number } }

/** One issue of a plan that runs. */
export interface RunningPiece {
  issue: string
  title: string
  /** Its status, as `status_kind` of a row. */
  status_kind: string
  who: Doer
  /** What it runs on. */
  model: string
  /** Which try this is, from 1 on. */
  tries: number
  /** One more word about it, by Nonlinear and never by a model: "proven". */
  note: string | null
  state: RunState
  /** Its chat while it works, and else the issue. */
  href: string
}

// ---------------------------------------------------------------- Stopped

/** Somebody whom the owner opened by hand. Nonlinear can't end that, so it only asks. */
export interface AskedToStop {
  crew: number
  issue: string | null
  /** Where the owner opened it, with the word before it: "the Terminal". */
  where: string
  /** `null`: it hasn't heard of it yet. */
  heard_at: number | null
  has_stopped: boolean
}

export interface StoppedView {
  at: number
  /** What GitHub had already. */
  sent_already: readonly { pull: number; issue: string | null; at: number }[]
  not_ours: readonly AskedToStop[]
}

// ---------------------------------------------------------------- Questions with several answers

/** One try that didn't work, in one line. */
export interface TryView {
  number: number
  began_at: number
  ended_at: number
  /** What came of it, in the orchestrator's own words. The page puts quotation marks around them. */
  says: string
}

/** After so many tries nobody works on an issue any more, and the owner decides. */
export interface FailedView {
  issue: string
  title: string
  /** Who tried it last. */
  who: number
  tries: readonly TryView[]
  /** The orchestrator's hint for one more try, in its own words. */
  hint: string | null
  /** Who else could do it, and why, as a sentence in the orchestrator's own words. */
  suggest: { who: number; why: string } | null
  /** Its example of what could be asked for instead, in its own words. */
  instead: string | null
  /** The issues that wait for this one. */
  needed_by: readonly string[]
  /** What the orchestrator would do. */
  would: FailedWay | null
}
export type FailedWay = 'again' | 'give' | 'change' | 'leave_out' | 'myself'
export interface FailedAnswer {
  way: FailedWay
  /** Who gets it. Only with `give`, and then never `null`. */
  to: number | null
  /** The owner's words. */
  hint: string
}

/** The main branch fails a check, so nothing more is merged into it. */
export interface MainFailsView {
  /** The pull request after which it failed. */
  since: { pull: number; at: number } | null
  /** Both are GitHub's words for a check of the repository. */
  checks: readonly { name: string; says: string; href: string | null }[]
  /** Who could mend it. */
  mender: number | null
  would: MainWay | null
}
export type MainWay = 'mend' | 'take_back' | 'myself'

// ---------------------------------------------------------------- The log

/** One thing that happened to a goal, who decided it, and why. */
export interface LogLine {
  key: string
  at: number
  does: Does
  /** Nonlinear's own sentence. */
  text: string
  /** `rule`: Nonlinear itself, by a rule. */
  by: 'lead' | 'owner' | 'rule'
  /** With `lead` the orchestrator's own words, in quotation marks. Else a sentence of Nonlinear's. */
  why: string
  /** What it is about. */
  href: string | null
}
