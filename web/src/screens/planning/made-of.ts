import type { ProjectView } from '../../wire/ProjectView.ts'

// What a project's overview, a cycle and the roadmap are made of, for the pages. The server has the parts
// of a project: `project/from-server.ts` makes these out of them. It has nothing yet of cycles, the roadmap
// and how it went from day to day. Those are the forms that the plan names for the core.

/** What is counted: `Scope` of the core. */
export type Scope = { project: number } | { milestone: number } | { cycle: number } | { initiative: number }

/** Which of the issues on a day. `not_begun`: what is in it, and neither begun nor done. `open`: what
    isn't done, begun or not. The plan of the core has the first three. */
export type Which = 'all' | 'begun' | 'done' | 'not_begun' | 'open'

export interface Sum {
  issues: number
  points: number
  /** So many of the issues have no estimate, and are in no point. */
  without: number
}

/** How it stood at the end of a day. */
export interface FlowPoint {
  day: string
  all: Sum
  /** Begun, and not done. `null`: not known on that day. */
  begun: Sum | null
  done: Sum
}

export interface Flow {
  /** The oldest first. The last one is how it stands now, or how it stood on the last day. */
  points: FlowPoint[]
  begun_known_from: string | null
  /** So many issues were emptied from the trash, and are in no point. */
  emptied: number
}

/** When it is finished if it goes on like the last weeks. */
export interface Pace {
  /** So many whole weeks it is worked out from. */
  weeks: number
  early: string
  /** `null`: at its slowest it doesn't end. */
  late: string | null
}

/** Why no day can be said. The core's plan has two rates for `more_comes_than_goes`. The page says
    how many there were in those weeks, and opens those that were added, so it needs them by name. */
export type NoPace = 'nothing_left' | { too_short: { weeks: number } } | { more_comes_than_goes: { weeks: number; added: string[]; done: string[] } }

/** How sure a day is. `due_on` is always the last day of the time that is meant. */
export type DueBy = 'day' | 'month' | 'quarter' | 'half' | 'year'

export type Health = 'on_track' | 'at_risk' | 'off_track'

/** A milestone of a project. */
export interface Milestone {
  id: number
  project: number
  name: string
  note: string
  due_on: string | null
  due_by: DueBy
  all: number
  begun: number
  done: number
  /** The day of its last finished issue, once all are done. */
  finished_on: string | null
}

/** What was counted between two updates, each with its issues. As much of it as is shown. */
export interface Facts {
  /** From and to, in UTC milliseconds. */
  from: number
  to: number
  done: string[]
  added: string[]
  canceled: string[]
  sent_back: string[]
  stuck: string[]
  waits_for_owner: string[]
  /** How long was worked on it, in milliseconds. Without it nothing is said about that: nobody counts it yet. */
  worked?: number | undefined
}

/** An update that isn't out. */
export interface UpdateDraft {
  id: number
  /** `null`: whoever wrote it hasn't said yet. */
  health: Health | null
  text: string
  /** A name of the crew, or `owner`. */
  drafted_by: string
  at: number
  /** The issues that were finished since it was written. */
  done_since: string[]
}

/** How often an update is asked for. `weeks: null`: never. A weekday from 0, Sunday, to 6. */
export interface UpdateEvery {
  weeks: number | null
  weekday: number
}

/** A milestone whose day had gone by when an update was published. */
export interface LateStep {
  id: number
  name: string
  due_on: string
  due_by: DueBy
  all: number
  done: number
}

/** An update that is out. */
export interface ProjectUpdate {
  id: number
  health: Health
  text: string
  facts: Facts
  /** Milestones whose day had gone by when it was published, so that what stood beside "On track" stays
      with it. */
  late_steps?: readonly LateStep[] | undefined
  /** Names of the crew, or `owner`. */
  drafted_by: string
  published_by: string
  at: number
}

/** How it is going, and who said so. */
export interface HealthSaid {
  health: Health
  by: string
  at: number
}

/** A project with what planning adds to it. */
export interface PlannedProject {
  project: ProjectView
  /** It came from outside, and so its words keep their mark. */
  outside?: boolean | undefined
  due_by: DueBy
  /** Its milestones, in their order. */
  steps: Milestone[]
  all: number
  begun: number
  done: number
  /** That of its last update. */
  said: HealthSaid | null
  /** The projects that this one waits for, by their numbers. */
  waits_for: number[]
}

export type CycleState = 'next' | 'running' | 'over'

export interface Cycle {
  id: number
  team: string
  number: number
  name: string | null
  note: string
  starts_on: string
  ends_on: string
  state: CycleState
}

/** What was in a cycle, by when it came. `in_the_break`: done in the break after it. */
export interface Came {
  at_start: string[]
  later: string[]
  in_the_break: string[]
}

export type InitiativeState = 'idea' | 'planned' | 'running' | 'done' | 'canceled'

export interface Initiative {
  id: number
  name: string
  goal: string
  color: string | null
  state: InitiativeState
  priority: number
  labels: number[]
  due_on: string | null
  due_by: DueBy
  parent: number | null
  position: number
  said: HealthSaid | null
  /** Its own, by their numbers. Those of the smaller ones below it aren't among them. */
  projects: number[]
}

/** The steps of a team's estimates. `any`: every number, so hours too. `shirts` are kept as the numbers of
    `fibonacci`. */
export type Scale = 'off' | 'any' | 'fibonacci' | 'doubling' | 'even' | 'shirts'

export interface Estimates {
  scale: Scale
  /** Two more steps. */
  longer: boolean
  /** 0 is a step too. */
  zero: boolean
  /** Above this an issue is better split into parts first. */
  split_above: number | null
}

/** Until when a vote runs: so many hours, to the end of a day, or without an end. Whoever connects it works
    out the moment, in the time zone of the workspace. */
export type VoteUntil = { hours: number } | { day: string } | null

export interface VoteAsked {
  /** Names of the crew. */
  who: string[]
  until: VoteUntil
  /** The numbers show at once, and not when it is over. */
  shows_at_once: boolean
}

/** A vote that runs. Unless `shows_at_once` was chosen, it has no place for what the agents said:
    nobody may see a number before it is over, not the owner either. */
export interface RunningVote {
  id: number
  /** In UTC milliseconds. `null`: it has no end. */
  until: number | null
  /** The numbers show while it runs, and not only when it is over. */
  shows_at_once: boolean
  asked: { crew: string; has_voted: boolean; said?: { size: number; why: string } | null }[]
  /** What the owner said. */
  mine: { size: number; why: string } | null
}

export interface VoteSaid {
  /** A name of the crew, or `owner`. */
  who: string
  size: number
  why: string
}

/** How a vote ended. The plan has only the number for `all_say`. The page shows who said it, and why. */
export type VoteResult =
  | { all_say: { size: number; said: VoteSaid[] } }
  | { apart: { low: VoteSaid; high: VoteSaid; others: VoteSaid[] } }
  | { too_few: { said: VoteSaid[]; of: number } }

/** On which days something comes back. Weekdays from 0, Sunday, to 6. In a month without that day, `month_day`
    is its last one, so 31 always is. `nth`: 1 to 4, and -1 is the last. */
export type Every =
  | 'day'
  | 'weekday'
  | { week: number[] }
  | { month_day: number }
  | { month_weekday: { nth: number; weekday: number } }
  | { year: { month: number; day: number } }

/** `each`: 2 is every second week. `at`: "08:00", in the time zone of the workspace. */
export interface Repeat {
  every: Every
  each: number
  at: string
}

/** What somebody makes of it. `template: null`: the text of the issue becomes one. */
export interface RepeatDraft {
  template: number | null
  repeat: Repeat
  /** It doesn't come before this day. */
  first_on: string
  due_after_days: number | null
  /** Names of the crew, or `owner`: who gets it, one after the other. The first one gets the next. Nobody:
      whoever is free takes it. */
  turns: string[]
}

/** An issue that comes back. */
export interface Repeating extends RepeatDraft {
  id: number
  /** That of its template. */
  name: string
  on: boolean
  /** The day on which it comes next. */
  next_on: string | null
  /** The last one, if it is still open. As long as it is, no new one is made. */
  open: { id: string; since: string } | null
  is_template_in_trash: boolean
}

/** What of a team's Triage is set in its settings. The piece for Triage has a longer type with the same names. */
export interface TeamTriage {
  on: boolean
  /** What agents file on their own waits there. */
  agents_wait: boolean
  /** Somebody of the crew who may sort it, too. */
  sorted_by: string | null
}

/** A weekday from 0, Sunday, to 6. */
export interface CycleSettings {
  on: boolean
  /** 1 to 8. */
  weeks: number
  weekday: number
  /** The weeks between two cycles. */
  rest_weeks: number
  /** How many are there before they begin. */
  ahead: number
  /** What begins or gets done without a cycle joins the one that runs. */
  adds_begun: boolean
  adds_done: boolean
}
