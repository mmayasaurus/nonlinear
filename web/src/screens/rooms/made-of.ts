import type { AskView } from '../../wire/AskView.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { ChangedSince } from '../../wire/ChangedSince.ts'
import type { Handoff } from '../../wire/Handoff.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'

// What the pages of the rooms and of the crew at work are made of, until the core has it. These
// are the forms that the plan names (docs/superpowers/plans/2026-12-26-stage-5-rooms-and-crew.md,
// Tasks 2 to 11b), as ts-rs would write them out. Whoever connects the pages puts the types of
// `web/src/wire/` in here, and nothing else changes. Where a form has more than the plan says,
// a comment says "not in the plan".
//
// Three names stand for something else in `wire/` already: `Shift` (one session of a program),
// `Became` (what became of an issue) and `Holds`. So these have others here.

/** UTC milliseconds. */
export type Ms = number

// ---------- Rooms ----------

export type RoomId = 'everyone' | { project: number } | { issue: string } | { one: number } | { pair: [number, number] }
export type SaidId = { comment: number } | { message: number }
/** Whom a message is for. `holder` is whoever has the issue once they are told. */
export type Name = { crew: number } | 'holder' | 'everybody' | 'owner'

/** What is sent. `room` says where. */
export interface Say {
  room: RoomId
  text: string
  names: Name[]
  answers: SaidId | null
}

/** Why somebody hasn't been told yet. `full`: it has heard as often as it may in this hour. */
export type Why = 'working' | { finished: Ms } | { resting: Ms | null } | 'off_shift' | 'full'
export type NoMore = 'rounds' | 'talk_off'
/** How far a message got for one name. */
export type Named = { waits: Why } | { told: Ms } | { read: Ms } | { not_told: NoMore }
export interface NamedView {
  who: Name
  /** The number of whoever it is for by now. */
  to: number | null
  state: Named
}

/** What a message became. The plan has the number only: the words are not in the plan. */
export type MadeOf = { issue: string } | { fact: number } | { decision: number }

/** Not in the plan: that a talk was settled, and why it is open again. */
export interface OpenedAgain {
  /** Who had settled it. */
  settled_by: string
  by: string
  at: Ms
  /** Somebody answered. Otherwise `by` opened it by hand. */
  by_answer: boolean
}

export interface SaidView {
  id: SaidId
  /** `owner`, or the name of a crew member. From the key, never from the text. */
  by: string
  at: Ms
  text: string
  /** Neither the owner nor the crew wrote it. */
  outside: boolean
  answers: SaidId | null
  names: NamedView[]
  files: AttachmentView[]
  became: MadeOf[]
  /** Who settled the talk that this began, and when. */
  settled: [string, Ms] | null
  opened_again: OpenedAgain | null
}

/** What a room shows, in the order of time. */
export type Line = { said: SaidView } | { asks: AskView } | { handoff: Handoff }

export interface RoomView {
  room: RoomId
  /** `Everyone`, the name of a project, `TST-21, the import`, or the two names. */
  name: string
  new: number
  last_at: Ms | null
  open_names: number
}

/** A page of a room, the oldest line first. */
export interface RoomPage {
  lines: Line[]
  /** There are older ones. */
  more: boolean
}

/** Two agents that go back and forth, and nothing changes. Not in the plan as a form. */
export interface CircleView {
  room: RoomId
  /** What the room is called inside a sentence: `TST-34`, or the name of a project. */
  room_name: string
  /** The two, by name. */
  between: [string, string]
  rounds: number
  at: Ms
  /** The last ones, the oldest first. */
  said: Pick<SaidView, 'id' | 'by' | 'at' | 'text' | 'outside'>[]
}

/** The talk of two agents about an issue, as the page of that issue shows it. */
export interface PairView {
  room: RoomId
  between: [string, string]
  said: Pick<SaidView, 'id' | 'by' | 'at' | 'text' | 'outside'>[]
}

// ---------- The crew at work ----------

/** The plan calls it `Shift`. `until`: when its plan is full again, if anybody knows. */
export type OnShift =
  | { working: string[] }
  | 'free'
  | { quiet: string[] }
  | { resting: { until: Ms | null; holds: string[] } }
  | { out_of_plan: { until: Ms; holds: string[] } }
  | 'off'

/** One of the crew as a room and "Who is there" show it. Everything beside `shift` is not in the plan. */
export interface AgentNow {
  id: number
  name: string
  family: string
  portrait: string | null
  shift: OnShift
  /** The issue that it said it is stuck on. */
  stuck: string | null
  /** It has a question for the owner. */
  waiting_on_you: boolean
  /** What it checks right now. */
  checks: string | null
  /** What it leads, such as a project. */
  leads: string | null
  /** When it stopped and nothing kept it going. Only a hook can say so. */
  finished_at: Ms | null
  /** The allowance that is used up, by its name, if it rests. */
  used_up: string | null
}

export type PauseWhat = 'all' | { team: string } | { project: number } | { account: string } | { crew: number }
export interface PauseView {
  id: number
  what: PauseWhat
  /** Its name of today. */
  name: string
  by: string
  at: Ms
  /** `null`: until the owner says "Continue". */
  until: Ms | null
}

export type Talk = 'off' | 'little' | 'more' | 'free'
/** `null`: there is no limit. The last two are not among the plan's `TalkNumbers`, only in its table. */
export interface TalkNumbers {
  an_hour: number | null
  rounds: number | null
  names: number | null
  letters: number | null
  /** In percent. */
  nearly: number | null
  /** In minutes. Once. */
  remind_after: number | null
  /** In hours. */
  out_after: number | null
}
export interface TalkView {
  talk: Talk
  numbers: TalkNumbers
  /** Agents may write to everybody at once. */
  everybody: boolean
  /** Today, for each agent. */
  heard: { crew: number; told: number; read: number }[]
}

/** An allowance that is nearly used up, and who has something there. */
export interface NearlyUsed {
  /** What the account is called. */
  account: string
  /** In percent. */
  used: number
  /** When it is used up if it goes on like this. */
  runs_out: Ms | null
  full_again: Ms | null
  /** Who has an issue there. */
  has: { crew: number; issue: string; title: string }
  /** Who could take it over: is free, may work there, and has room. */
  could: { crew: number; account: string; used: number } | null
}

/** `Store::undo_since`. With `really: false` nothing is changed. */
export interface UndoAll {
  back: HistoryLine[]
  /** Somebody has changed it since. `event`: which change of the agent it is about. The plan has no number. */
  moved_on: { event: number; issue: string | null; set: string | null; changed: ChangedSince }[]
  cant: [HistoryLine, string][]
  /** So many are older than these and don't fit. */
  left: number
}

/** After "Stop everything". Not in the plan of stage 5. */
export interface StoppedView {
  at: Ms
  agents: {
    crew: number
    /** `ended`: Nonlinear started it and ended it. `asked`: the owner opened it, so it can only be
        asked. `idle`: it wasn't working. */
    how: 'ended' | 'asked' | 'idle'
    /** What it was at, such as `TST-21`. */
    was: string | null
    /** Where it runs, if the owner opened it: "the Claude app". */
    where: string | null
    /** When it heard that it should stop. */
    heard_at: Ms | null
  }[]
}
