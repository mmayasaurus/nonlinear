import type { HookChange } from '../../wire/HookChange.ts'
import type { HookDoes } from '../../wire/HookDoes.ts'
import type { PullMark } from '../../wire/PullMark.ts'
import type { CrewView } from '../../wire/CrewView.ts'

// What these screens need beside the types of the server.

/** What GitHub says about a pull request, beyond how far along it is. From stage 3 on. */
export interface PullSaid {
  /** Without them nothing is said about checks. */
  checks?: { passed: number; failed: number; running: number }
  /** Comments that nobody has answered. */
  comments?: number
}

/** The server's answer to what adding the hooks does, or taking them away, with what it was
    asked for: the answer itself names neither. An answer that was on its way for another place,
    or for the other thing, is never taken for this one. */
export interface HookAnswer {
  /** The `id` of the `HookPlace`. */
  place: string
  does: HookDoes
  change: HookChange
}

/** Where things lead. A page of the window, such as `/issue/TST-14`. Nothing, if that page isn't
    built yet: then only the words show. */
export interface CrewLinks {
  issue: (id: string) => string | undefined
  /** The page of a pull request at GitHub. */
  pull: (pull: PullMark) => string
  /** The agent’s profile. */
  agent: (id: number) => string
  give?: (crew: CrewView) => (() => void) | string | undefined
  rules?: (id: number) => string | undefined
  /** The questions of this agent, in "Waiting on you". */
  questions: (crew: CrewView) => string | undefined
  accounts: string
}
