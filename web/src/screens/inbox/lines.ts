import type { InboxLine } from '../../wire/InboxLine.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { finishes } from '../issues/finishes.ts'
import { happenedInWords } from '../preferences/telling.ts'
import type { CircleView } from '../rooms/made-of.ts'

/** Two agents that went back and forth. The core has no line for them yet. Its issue is `null` in a
    room that isn't one of an issue. */
type CircleLine = Omit<InboxLine, 'kind'> & { kind: 'went_in_circles'; circle: CircleView }
export type NewsLine = (InboxLine & { circle?: undefined }) | CircleLine

/** What needs an answer or a check stands under "Waiting on you", and never here as well. The
    core gives none of those either. `other`: a later version of Nonlinear wrote it, and nobody
    here can say what it is about. */
const mayNeedALook: readonly NewsLine['kind'][] = ['triage', 'stuck', 'needs_somebody', 'sent_back', 'went_in_circles', 'other']
const wentWell: readonly NewsLine['kind'][] = ['finished', 'pull_merged']


/** The lines in their groups, the newest first. `began` is when this visit began: what was read
    before that stands below, and what is still new never does. */
export function sortInbox(lines: readonly NewsLine[], began: number) {
  const here = lines
    .filter(({ kind }) => mayNeedALook.includes(kind) || wentWell.includes(kind))
    .toSorted((a, b) => b.at - a.at || b.id - a.id)
  const isOld = ({ read_at: at }: NewsLine) => at !== null && at < began
  const away = here.filter((line) => !isOld(line))
  return {
    look: away.filter(({ kind }) => mayNeedALook.includes(kind)),
    well: away.filter(({ kind }) => wentWell.includes(kind)),
    before: here.filter(isOld),
  }
}

/** What happened, in words. It is in the past, because it can be over by now. */
export function sayInbox({ kind, by, pull, count, checked, circle }: Pick<NewsLine, 'kind' | 'by' | 'pull' | 'count' | 'checked' | 'circle'>): string {
  const who = by ?? 'Somebody'
  const often = count > 1 ? `, ${String(count)} times` : ''
  switch (kind) {
    case 'triage': return count === 1 ? 'A new issue arrived in Triage' : `${String(count)} new issues arrived in Triage`
    case 'went_in_circles': return `Went back and forth ${circle?.rounds === 1 ? 'once' : `${String(circle?.rounds ?? 'several')} times`}`
    case 'finished': return checked ? `${who} checked it, and it passed` : happenedInWords({ what: kind, by })
    case 'pull_merged': return pull === null ? happenedInWords({ what: kind, by }) : `Pull request ${String(pull)} was merged`
    case 'other': return 'Something that this version doesn’t know'
    default: return `${happenedInWords({ what: kind, by })}${often}`
  }
}

/** What has become of it since, if that takes the need away. */
export function sayNow({ kind, by }: Pick<NewsLine, 'kind' | 'by'>, row: IssueRow | undefined): string | null {
  if (!row || !mayNeedALook.includes(kind)) return null
  if (finishes(row.status_kind)) return row.status_kind === 'done' ? 'Finished since' : 'Closed since'
  // Two agents talk about an issue whoever has it.
  if (kind === 'went_in_circles') return null
  return row.claim && row.claim.crew !== by ? `${row.claim.crew} has it now` : null
}
