import type { AiProgram } from '../../wire/AiProgram.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'

// What these screens need and the server doesn't send yet. Once `crates/wire/` has a type of
// the same name, the made one takes its place, and the one here goes.

/** What became of an issue in the last 24 hours: the agent finished it, let it go, checked it,
    or checked it and sent it back. */
export interface Lately {
  row: IssueRow
  what: 'done' | 'let_go' | 'checked' | 'sent_back'
  at: number
}

/** What an agent has, checks and owns, and what it did lately. */
export interface AgentWork {
  has: IssueRow[]
  checks: IssueRow[]
  owns: IssueRow[]
  lately: Lately[]
  /** How many of its questions wait for the owner. */
  waiting_on_you: number
}

/** A pull request, as much as stands below its issue. */
export interface PullMark {
  number: number
  state: 'draft' | 'open' | 'merged' | 'closed'
  /** Its page at GitHub. */
  url: string
  /** From stage 3 on. Without it nothing is said about checks. */
  checks?: { passed: number; failed: number; running: number }
  /** Comments that nobody has answered. From stage 3 on, too. */
  comments?: number
}

/** One of the crew, as the crew page shows it. */
export interface CrewMember {
  crew: CrewView
  /** One of its sessions is open and was heard from not long ago: `ON_SHIFT` in the core. */
  on_shift: boolean
  /** Nothing if it never signed on. */
  last_heard: number | null
  work: AgentWork
}

/** One that was retired. */
export interface RetiredMember {
  crew: CrewView
  retired_at: number
  /** How many issues it finished in the last 30 days. */
  finished: number
}

/** What a program says about its own sign-in. `unknown` says why nobody knows. */
export type SignedIn = 'plan' | 'paid_key' | 'no' | { unknown: string }

/** An account that agents run on. */
export interface Account {
  label: string
  program: AiProgram
  /** The model family of whoever runs on it, such as "Claude". */
  family: string
  signed_in: SignedIn
  /** The program is on this Mac. */
  installed: boolean
  /** It has a folder of its own, so only `non run` starts a session on it. */
  own_folder: boolean
  /** The plan works with a key that the owner puts into the program's own settings. Nonlinear
      never sees it, and can't check it. */
  own_key: boolean
  /** The page of its maker that says where that key goes. */
  guide: string | null
}

/** One file of settings that hooks can be in. */
export interface HookPlace {
  id: string
  /** Such as "Codex, in Terminal". */
  name: string
  program: AiProgram
  /** The Codex app and the command may have different settings. */
  in: 'app' | 'terminal'
  file: string
  added: boolean
  last_sign: number | null
  /** Why the file can't be read or changed. Nothing in it was touched then. */
  trouble: string | null
}

/** What adding the hooks, or taking them away, does to that file. */
export interface HookChange {
  /** The `id` of the `HookPlace` that this is about. The question shows the lines only for the
      place that it asks about. */
  place: string
  /** What it was asked for: adding, or taking away. An answer to the one says nothing about the
      other, so the question shows only what was asked for the same. */
  does: 'add' | 'take_away'
  file: string
  /** The exact lines, as `non hooks show` prints them. Only Nonlinear's own. */
  lines: string[]
  /** How many hooks of others stand after Nonlinear's and get another place when those are
      taken away. Codex wants a yes again for each of them. */
  moves?: number
}

/** Where things lead. A page of the window, such as `/issue/TST-14`. */
export interface CrewLinks {
  issue: (id: string) => string
  /** The crew page with this agent's work beside the list. */
  agent: (id: number) => string
  /** The questions of this agent, in "Waiting on you". */
  questions: (crew: CrewView) => string
  crew: string
  accounts: string
  hooks: string
}
