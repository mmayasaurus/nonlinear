import type { InboxKind } from '../../wire/InboxKind.ts'
import type { InboxLine } from '../../wire/InboxLine.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { finishes } from '../issues/finishes.ts'
import { happenedInWords } from '../preferences/telling.ts'

/** What needs an answer or a check stands under "Waiting on you", and never here as well. The
    core gives none of those either. `other`: a later version of Nonlinear wrote it, and nobody
    here can say what it is about. */
const mayNeedALook: readonly InboxKind[] = ['stuck', 'needs_somebody', 'sent_back', 'other']
const wentWell: readonly InboxKind[] = ['finished', 'pull_merged']

/** The lines in their groups, the newest first. `began` is when this visit began: what was read
    before that stands below, and what is still new never does. */
export function sortInbox(lines: readonly InboxLine[], began: number) {
  const here = lines
    .filter(({ kind }) => mayNeedALook.includes(kind) || wentWell.includes(kind))
    .toSorted((a, b) => b.at - a.at || b.id - a.id)
  const isOld = ({ read_at: at }: InboxLine) => at !== null && at < began
  const away = here.filter((line) => !isOld(line))
  return {
    look: away.filter(({ kind }) => mayNeedALook.includes(kind)),
    well: away.filter(({ kind }) => wentWell.includes(kind)),
    before: here.filter(isOld),
  }
}

/** What happened, in words. It is in the past, because it can be over by now. */
export function sayInbox({ kind, by, pull, count, checked }: Pick<InboxLine, 'kind' | 'by' | 'pull' | 'count' | 'checked'>): string {
  const who = by ?? 'Somebody'
  const often = count > 1 ? `, ${String(count)} times` : ''
  switch (kind) {
    case 'finished': return checked ? `${who} checked it, and it passed` : happenedInWords({ what: kind, by })
    case 'pull_merged': return pull === null ? happenedInWords({ what: kind, by }) : `Pull request ${String(pull)} was merged`
    case 'other': return 'Something that this version doesn’t know'
    default: return `${happenedInWords({ what: kind, by })}${often}`
  }
}

/** What has become of it since, if that takes the need away. */
export function sayNow({ kind, by }: Pick<InboxLine, 'kind' | 'by'>, row: IssueRow | undefined): string | null {
  if (!row || !mayNeedALook.includes(kind)) return null
  if (finishes(row.status_kind)) return row.status_kind === 'done' ? 'Finished since' : 'Closed since'
  return row.claim && row.claim.crew !== by ? `${row.claim.crew} has it now` : null
}
