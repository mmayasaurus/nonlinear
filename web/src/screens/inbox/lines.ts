import type { InboxKind } from '../../wire/InboxKind.ts'
import type { InboxLine } from '../../wire/InboxLine.ts'

/** What needs an answer or a check stands under "Waiting on you", and never here as well. The
    core gives none of those either. `other`: a later version of Nonlinear wrote it, and nobody
    here can say what it is about. */
const mayNeedALook: readonly InboxKind[] = ['stuck', 'needs_somebody', 'sent_back', 'other']
const wentWell: readonly InboxKind[] = ['finished', 'pull_merged']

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

/** What happened, in words. */
export function sayInbox({ kind, by, pull, count, checked }: Pick<InboxLine, 'kind' | 'by' | 'pull' | 'count' | 'checked'>): string {
  const who = by ?? 'Somebody'
  const often = count > 1 ? `, ${String(count)} times` : ''
  switch (kind) {
    case 'stuck': return `${who} is stuck${often}`
    case 'needs_somebody': return 'Nobody has it any more'
    case 'sent_back': return `${who} sent it back${often}`
    case 'finished': return checked ? `${who} checked it, and it is done` : `${who} finished it`
    case 'pull_merged': return pull === null ? 'Its pull request is merged' : `Pull request ${String(pull)} is merged`
    case 'other': return 'Something that this version doesn’t know'
    // These never stand in the Inbox.
    case 'asked': return `${who} asks something`
    case 'reported': return `${who} passed on an answer`
    case 'needs_your_check': return `${who} finished it, and it needs your check`
    case 'from_nonlinear': return 'Nonlinear has trouble'
  }
}
