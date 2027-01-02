import type { InboxLine } from '../../wire/InboxLine.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { finishes } from '../issues/finishes.ts'
import { happenedInWords } from '../preferences/telling.ts'
import type { CircleView } from '../rooms/made-of.ts'

/** The gallery also shows the messages that led to the notification. */
type CircleLine = Omit<InboxLine, 'kind'> & { kind: 'went_in_circles'; circle: CircleView }
export type NewsLine = (InboxLine & { circle?: undefined }) | CircleLine

/** What needs an answer or a check stands under "Waiting on you", and never here as well. The
    core gives none of those either. `other`: a later version of Nonlinear wrote it, and nobody
    here can say what it is about. */
const mayNeedALook: readonly NewsLine['kind'][] = ['pull_comments', 'pull_failed', 'activity', 'in_view', 'automation', 'vote_ended', 'opinions_ended', 'update_drafted', 'triage', 'stuck', 'needs_somebody', 'sent_back', 'went_in_circles', 'named_you', 'woke', 'reaction', 'other', 'page_note', 'canvas_note']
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
    suggested: lines.filter(({ kind }) => kind === 'page_suggested').toSorted((a, b) => b.at - a.at),
    look: away.filter(({ kind }) => mayNeedALook.includes(kind)),
    well: away.filter(({ kind }) => wentWell.includes(kind)),
    before: here.filter(isOld),
  }
}

/** What happened, in words. It is in the past, because it can be over by now. */
export function sayInbox(line: Pick<NewsLine, 'kind' | 'by' | 'pull' | 'count' | 'checked' | 'circle' | 'reason' | 'page_suggested' | 'update'>): string {
  const { reason, kind, count } = line
  if (kind === 'in_view') {
    const issues = `${String(count)} ${count === 1 ? 'issue' : 'issues'}`
    return reason ? `${reason} · ${issues}` : `${issues} added to a saved view`
  }
  const what = activity(line)
  return reason ? `${what} · ${reason}` : what
}

function activity({ kind, by, pull, count, checked, circle, page_suggested: page, update }: Pick<NewsLine, 'kind' | 'by' | 'pull' | 'count' | 'checked' | 'circle' | 'page_suggested' | 'update'>): string {
  const who = by ?? 'Somebody'
  const often = count > 1 ? `, ${String(count)} times` : ''
  switch (kind) {
    case 'automation': return 'Automation'
    case 'triage': return count === 1 ? 'A new issue arrived in Triage' : `${String(count)} new issues arrived in Triage`
    case 'went_in_circles': return circle ? `Went back and forth ${circle.rounds === 1 ? 'once' : `${String(circle.rounds)} times`}` : happenedInWords({ what: kind, by })
    case 'finished': return checked ? `${who} checked it, and it passed` : happenedInWords({ what: kind, by })
    case 'pull_comments': return pull === null ? happenedInWords({ what: kind, by }) : `New comments on pull request ${String(pull)}`
    case 'pull_failed': return pull === null ? happenedInWords({ what: kind, by }) : `A check failed on pull request ${String(pull)}`
    case 'pull_merged': return pull === null ? happenedInWords({ what: kind, by }) : `Pull request ${String(pull)} was merged`
    case 'page_suggested': return `${who} suggested ${page?.waiting === 1 ? '1 change' : `${String(page?.waiting ?? count)} changes`}`
    case 'update_drafted': return update === undefined ? `${happenedInWords({ what: kind, by })}${often}` : `${who} edited a project update`
    case 'other': return 'This version of Nonlinear doesn’t recognize this activity.'
    default: return `${happenedInWords({ what: kind, by })}${often}`
  }
}

/** What has become of it since, if that takes the need away. */
export function sayNow({ kind, by, done_at }: Pick<NewsLine, 'kind' | 'by' | 'done_at'>, row: IssueRow | undefined): string | null {
  if (kind === 'update_drafted' && done_at !== null) return 'Draft discarded'
  if (!row || !mayNeedALook.includes(kind)) return null
  if (finishes(row.status_kind)) return row.status_kind === 'done' ? 'Completed since' : 'Closed since'
  // Two agents talk about an issue whoever has it.
  if (kind === 'went_in_circles') return null
  return row.claim && row.claim.crew !== by ? `Claimed by ${row.claim.crew}` : null
}
