import type { Allowance } from '../wire/Allowance.ts'
import type { Behind } from '../wire/Behind.ts'
import type { Counts } from '../wire/Counts.ts'
import type { FilesRead } from '../wire/FilesRead.ts'
import type { NoIssueTokens } from '../wire/NoIssueTokens.ts'
import type { OtherTokens } from '../wire/OtherTokens.ts'
import type { SessionFolder } from '../wire/SessionFolder.ts'
import type { Tokens as Usage } from '../wire/Tokens.ts'
import type { TokenPrice } from '../wire/TokenPrice.ts'
import type { WorkDay } from '../wire/WorkDay.ts'

// What "Usage and stats" and the files of an issue show. ./usage/from-server.ts makes it of what
// the server says.

export type { Behind, Counts, WorkDay }

/** UTC milliseconds. */
export type Ms = number

/** Somebody of the crew, as much as a face and a name need. */
export interface Agent {
  name: string
  portrait: string | null
}

// ---------------------------------------------------------------- AI plans

/** One limit of a plan, such as "This week, all models". */
export interface Limit {
  /** As the program calls it, if Nonlinear has no words of its own for it. */
  name: string
  /** In percent. Can be more than 100. What is no number from 0 on is shown as "Not known". */
  used: number | null
  allowance?: Allowance
  /** When it begins again. Nothing if the program didn't say. */
  full_again: Ms | null
  /** When it is used up if it goes on like this. Only if that can be told. */
  runs_out: Ms | null
  /** Whether nobody can go on with the account once this limit is used up. `false`: only what
      it is for stops, as with a limit for one model. `null`: the program didn't say. Then the
      page names the limit and says nothing about who can go on. */
  stops_all: boolean | null
}

/** What was known before, when a program gives no answer now. */
export interface LastKnown {
  at: Ms
  limits: Pick<Limit, 'name' | 'used'>[]
}

/** `at`: when the program gave this answer, or didn't. Each account is asked by itself, at most
    every 10 minutes, so each answer has its own time. */
export type PlanAnswer =
  | { kind: 'limits'; at: Ms; limits: Limit[] }
  | { kind: 'no_answer'; at: Ms; last: LastKnown | null; reason?: string }
  /** It did answer, but in a form that Nonlinear doesn't know. `shows`: what a person types
      in the program itself to see it, such as `/usage`. */
  | { kind: 'odd'; at: Ms; shows: string | null; last: LastKnown | null }
  /** The program used a model to answer, which takes something from the plan. Nonlinear stopped
      asking this account at once. It is asked again only if the owner asks for this account
      by name: asking all leaves it out. */
  | { kind: 'used_model'; at: Ms; shows: string | null; last: LastKnown | null }
  | { kind: 'paid_key' }
  /** There is no way to ask this program. */
  | { kind: 'cannot_ask'; notTold?: boolean }
  /** It is asked for the first time just now. */
  | { kind: 'asking' }

/** One AI account and what is left of its plan. */
export interface PlanAccount {
  id: string
  /** Such as "Claude, account 1". */
  name: string
  /** The program's own name, such as "Claude". */
  program: string
  /** Who works on it, in the crew's order. */
  agents: Agent[]
  /** What is being worked on with it now. */
  working: { agents: string[]; issues: string[] }
  /** Whether it could go on with credits, which cost money. `null`: it didn't say. */
  credits: boolean | null
  /** From when it can be asked again, whatever it answered, also with a model. Before that a
      press would ask nothing, so the button says so. `null`: now. */
  ask_again_at: Ms | null
  canAsk?: boolean
  isAsking?: boolean
  answer: PlanAnswer
}

// ---------------------------------------------------------------- Tokens

export type Span = '7' | '30' | '90' | 'all'

export type Period = Span | 'month' | 'last' | 'custom'

export interface TokenIssue {
  would_have_cost?: TokenPrice
  id: string
  title: string
  status_kind: string
  /** Who had it. */
  agents: Agent[]
  tokens: number
  sessions: number
}

/** What was read and written in a span. */
export interface Tokens {
  /** The span that these numbers are for. While that isn't the one that is chosen, the page
      shows "Counting…" and none of them. */
  span: Period
  /** The oldest first, no day left out. `null`: nothing was counted on that day, which isn't
      the same as 0. The last one is today. */
  days: Usage['days']
  previous?: Usage['previous']
  spent?: Usage['spent']
  sources?: Usage['sources']
  earlier_prices?: Usage['earlier_prices']
  /** In the crew's order. `null`: this one isn't counted. */
  agents: (Agent & { model: string | null; counts: Counts | null })[]
  /** What nobody in the crew read and wrote, or nobody that can be told: the owner's own sessions
      are among it. So the table comes to the same sum as the days. */
  no_agent: Counts | null
  programs: { name: string; counts: Counts | null }[]
  /** In the order in which they are listed, behind them those that were removed. `key` is their
      own: two can have the same name. */
  accounts: { key: string; name: string; program?: string; counts: Counts | null }[]
  projects: { key?: string; name: string; counts: Counts }[]
  models: { name: string; counts: Counts | null }[]
  /** The ones with the most, the biggest first. */
  issues: TokenIssue[]
  other_issues: OtherTokens | null
  no_issue: NoIssueTokens | null
  /** Whose files are read, such as "Claude" and "Codex". */
  counted_programs: string[]
  /** In dollars, at the prices for paid keys. `null`: no price is known. `without` are the models
      of which some isn't in it, because its price isn't known. */
  would_have_cost: { dollars: number | null; without: string[] } | null
  /** Every program that ran on a paid key at any time in the span, not only now. `null`: the
      server can't know, and then the page says nothing about who paid. */
  paid_in_span: string[] | null
  /** Old files are still being read, so the numbers grow. */
  is_reading: boolean
  /** How far that is, once somebody has counted the files. */
  files: FilesRead | null
  /** Of which programs something is missing, so that their numbers can be too low: files and
      folders that couldn't be read, and lines in a form that Nonlinear doesn't know. */
  missing: { program: string; not_read: number; not_understood: number }[]
}

/** Counting is off until the owner turns it on. */
export interface NotCounting {
  folders: SessionFolder[]
  /** It was on before, and the owner turned it off again. What was counted then is kept. */
  counted_before: boolean
}

// ---------------------------------------------------------------- Work

/** Half of them took no longer than `half`. */
export interface HowLong {
  half: Ms
  /** Longest first. */
  longest: { id: string; title: string; took: Ms }[]
}

/** What was done in a span. */
export interface WorkStats {
  /** The span that these numbers are for. While that isn't the one that is chosen, the page
      shows "Counting…" and none of them. */
  span: Span
  days: WorkDay[]
  finished: Behind
  opened: Behind
  /** How many issues were open at the beginning of the span, and how many are at its end. New
      minus finished isn't that: issues are also canceled, put in the trash and opened again.
      `null`: not known, and then nothing is said about the pile. */
  open_before: number | null
  open_now: number | null
  /** In the crew's order. `at_work` in milliseconds, `null` if it isn't known. */
  agents: (Agent & { finished: Behind; checked: Behind; sent_back: Behind; at_work: Ms | null })[]
  projects: {
    id: number
    name: string
    /** `null`: nobody has chosen one. */
    color: string | null
    open: Behind
    finished: Behind
    overdue: Behind
    at_work: Ms | null
  }[]
  /** How long questions waited for the owner. `null`: there were none. */
  waited: HowLong | null
  /** From claimed to done. */
  took: HowLong | null
  stuck: { times: Behind; longest: { id: string; lasted: Ms } | null }
  checks: { passed: Behind; sent_back: Behind; open: Behind }
}

/** What is so right now, whatever span is chosen. */
export interface WorkNow {
  /** How many things wait for the owner, and since when the oldest does. */
  waiting: number
  oldest: Ms | null
  stuck: { agent: string | null; issue: string }[]
}

// ---------------------------------------------------------------- Files

/** A file on its way to an issue, or one that didn't get there. The files go on as long as the
    window is there, also when another page is open, and the bar at the bottom of the window
    counts them. A window that closes meanwhile asks first, as for anything unsaved.

    A line stays until somebody takes it away or the next files come, so that what wasn't
    attached can be read, and so that no other line comes to lie under a pointer or a key. The
    next files take away only what is `attached`, `stopped` or `too_big`. What is on its way
    stays, and so does what was `refused`: a pasted picture is nowhere else. */
export type Going = {
  /** Given by the window. */
  key: string
  name: string
  /** In bytes. */
  size: number
  /** The number of the file whose next version it becomes. Without it, its name decides. */
  file?: number
} & (
  | { state: 'attached' }
  | { state: 'going'; sent: number }
  /** It waits for its turn. `version`: it becomes this one of a file that is there. `isHeld`: the
      version before it wasn't attached, and it waits until that is tried again or let go. */
  | { state: 'next'; version: number | null; isHeld?: boolean }
  | { state: 'too_big' }
  /** What the server said, or that it didn't answer. It can be tried again. `inTrash`: the file
      whose version it was to become is there, and is put back first then. `isGone`: that file was
      removed for good, so trying again would never help. */
  | { state: 'refused'; why: string; inTrash?: boolean; isGone?: boolean }
  /** The owner stopped it, alone or with "Stop all of them". `isBack`: the file whose version it
      was to become was put back for it, just before. */
  | { state: 'stopped'; isBack?: boolean }
)

/** What was fetched of a file. The window decides by `fileKind` how much of it. */
export type FileContent =
  | { state: 'fetching'; got: number | null }
  /** What the server said. `isLost`: it said nothing, because it was away. Then it is fetched
      again once it is back. */
  | { state: 'refused'; why: string; isLost?: boolean; damaged?: boolean }
  /** Pictures, sound and films: all of it. */
  | { state: 'here'; blob: Blob }
  /** Text, web pages and SVG. `lines` and `whole` are about the file, not about `text`. */
  | { state: 'text'; text: string; utf16?: true; whole: boolean; lines: number | null }
  /** It isn't fetched, because it can't be shown, or is too big to play here. */
  | { state: 'left' }

/** What a version of a file is the proof for: a line of "done means". */
export interface Proves {
  version: number
  line: number
  text: string
}
