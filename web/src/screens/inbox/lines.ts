import type { CircleView } from '../rooms/made-of.ts'

// The core has no type for a line of the Inbox yet. This is what the screen needs of one, with
// the kinds that the plan names.
export type InboxKind =
  | 'asked' | 'reported' | 'needs_your_check' | 'from_nonlinear' | 'new_folder'
  | 'stuck' | 'needs_somebody' | 'sent_back' | 'went_in_circles'
  | 'finished' | 'checked' | 'pull_merged'

export interface InboxLine {
  id: number
  at: number
  kind: InboxKind
  /** Empty for a circle in a room that isn't one of an issue. */
  issue: string
  /** Who did it. Nobody if that isn't known, as for a pull request. */
  by: string | null
  /** What was said about it: why it is stuck, what is missing, what was shown. */
  text: string | null
  /** The number of the pull request. */
  pull: number | null
  /** How often it happened in ten minutes. Those are one line. */
  count: number
  read_at: number | null
  /** The two agents that went back and forth, for `went_in_circles`. */
  circle?: CircleView
}

/** What needs an answer or a check stands under "Waiting on you", and never here as well. */
const mayNeedALook: readonly InboxKind[] = ['stuck', 'needs_somebody', 'sent_back', 'went_in_circles']
const wentWell: readonly InboxKind[] = ['finished', 'checked', 'pull_merged']

/** The lines in their groups, the newest first. `since` is when the owner was last here. */
export function sortInbox(lines: readonly InboxLine[], since: number) {
  const here = lines
    .filter(({ kind }) => mayNeedALook.includes(kind) || wentWell.includes(kind))
    .toSorted((a, b) => b.at - a.at || b.id - a.id)
  const away = here.filter(({ at }) => at >= since)
  return {
    look: away.filter(({ kind }) => mayNeedALook.includes(kind)),
    well: away.filter(({ kind }) => wentWell.includes(kind)),
    before: here.filter(({ at }) => at < since),
  }
}

/** The number beside "Inbox" in the sidebar. */
export function countUnread(lines: readonly InboxLine[]): number {
  const { look, well, before } = sortInbox(lines, 0)
  return [...look, ...well, ...before].filter(({ read_at }) => read_at === null).length
}

/** What happened, in words. */
export function sayInbox({ kind, by, pull, count, circle }: InboxLine): string {
  const who = by ?? 'Somebody'
  const often = count > 1 ? `, ${String(count)} times` : ''
  switch (kind) {
    case 'stuck': return `${who} is stuck${often}`
    case 'needs_somebody': return 'Nobody has it any more'
    case 'sent_back': return `${who} sent it back${often}`
    case 'went_in_circles': return `Went back and forth ${circle?.rounds === 1 ? 'once' : `${String(circle?.rounds ?? 'several')} times`}`
    case 'finished': return `${who} finished it`
    case 'checked': return `${who} checked it, and it is done`
    case 'pull_merged': return pull === null ? 'Its pull request is merged' : `Pull request ${String(pull)} is merged`
    // These never stand in the Inbox.
    case 'asked': return `${who} asks something`
    case 'reported': return `${who} passed on an answer`
    case 'needs_your_check': return `${who} finished it, and it needs your check`
    case 'from_nonlinear': return 'Nonlinear has trouble'
    case 'new_folder': return 'Nonlinear asks about a new folder'
  }
}


