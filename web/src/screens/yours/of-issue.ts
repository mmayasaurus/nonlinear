import type { Emoji, FilledIn, OwnField, OwnValue, PickedChoices, Reaction, ReactsTo, Snoozed, SnoozeOp } from './made-of.ts'

/** What the page of an issue gets for the pieces that make it one's own. Each is there only if
    it is given. How far a change has come stands in `writing.saving`, by its place: `snooze`,
    `starts_on`, and `own 7` for the field with the number 7. */
export interface IssueYours {
  snooze?: {
    /** `null`: it is awake. */
    snoozed: Snoozed | null
    onSnooze: (op: SnoozeOp) => void
    onWake: () => void
  }
  reactions?: {
    onIssue?: boolean
    of: (to: ReactsTo) => readonly Reaction[]
    /** The server's no, in its own words, right below what it is about. */
    refused?: ((to: ReactsTo) => string | undefined) | undefined
    /** All that can be found by name. */
    all: readonly Emoji[]
    onReact: (to: ReactsTo, emoji: string, then: () => void) => void
    onTakeBack: (to: ReactsTo, emoji: string, then: () => void) => void
  }
  /** The day on which it is meant to begin, like "2026-12-21". */
  starts?: {
    on: string | null
    onChange: (from: string | null, to: string | null) => void
  }
  fields?: {
    /** Those of its team, in their order. */
    all: readonly OwnField[]
    filled: FilledIn
    /** `from`: what stood there when somebody began, so that the server can tell if it is
        something else by now. `then`: once the server has it, and not before. */
    onFill: (field: OwnField, from: OwnValue | null, to: OwnValue | null, then: () => void) => void
    /** The same for a field with several choices, where only what changed goes along. */
    onPick: (field: OwnField, change: PickedChoices) => void
    /** What a link leads to, if the window knows that. */
    nameOf?: ((address: string) => string | undefined) | undefined
  }
}
