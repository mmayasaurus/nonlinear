import { OUTPUT_COMMENT } from '../../parts/drafts.ts'
import { isReviewNote } from '../code/review-drafts.ts'
import { saidNothing } from '../waiting/sort.ts'
import { askOfDraft } from '../../parts/question.tsx'
import { checkOfDraft } from '../../parts/verdict.tsx'
import type { OpinionRound } from '../../wire/OpinionRound.ts'
import { WHY } from '../triage/sort.ts'
import { voteOfDraft } from '../votes/drafts.ts'
import type { IssueView } from '../../wire/IssueView.ts'

/** Which check waits for the owner now: when the work was finished. `null`: none does. */
export type CheckNow = number | null

/** Where a draft was written, if that place isn't on the page any more. Nothing for a draft
    whose place is still there. The words go on from "You were writing", as `YouWereWriting`
    of the parts wants them. `vote`: the one that is open now. `fields`: those that somebody added.
    As long as nobody knows which ones there are, nothing written there counts as gone. */
export function goneFrom(
  issue: Pick<IssueView, 'done_means' | 'comments' | 'asks'> & Partial<Pick<IssueView, 'status_kind'>>,
  check: CheckNow,
  name: string,
  { vote, fields, request }: { request?: OpinionRound | null | undefined; vote?: number | null | undefined; fields?: readonly { id: number }[] | undefined } = {},
): string | null {
  if (isReviewNote(name)) return placeInWords(name)
  if (name === WHY) return issue.status_kind === undefined || issue.status_kind === 'triage' ? null : placeInWords(name)
  if (request !== undefined) {
    const plan = /^plan (\d+) /.exec(name)
    if (plan) return request?.round === Number(plan[1]) && !request.built ? null : placeInWords(name)
    if (name.startsWith('opinion ')) {
      const where = name.slice('opinion '.length).replace(/ time$/, '')
      if (where === 'idea' || (request && where === String(request.round))) return null
      return placeInWords(name)
    }
  }
  const voted = voteOfDraft(name)
  if (voted) {
    if (vote === undefined || voted.vote === vote) return null
    return voted.kind === 'why' ? 'your reason for an estimate in a vote that’s no longer open' : 'your estimate in a vote that’s no longer open'
  }
  const ask = askOfDraft(name)
  if (ask !== null) return issue.asks.some((one) => one.id === ask && (one.answer === null || saidNothing(one))) ? null : 'an answer to a question that is answered now'
  const checked = checkOfDraft(name)
  if (checked) {
    if (checked.finishedAt === check) return null
    return checked.kind === 'check' ? 'what you saw, about a check that is over' : 'what is missing, about a check that is over'
  }
  const [, kind, number] = /^(line|tick|comment|own) (\d+)$/.exec(name) ?? []
  if (kind === undefined) return null
  // The field can be in the trash, or the issue is in another team now, which has other fields.
  if (kind === 'own') return !fields || fields.some(({ id }) => id === Number(number)) ? null : 'in a field no longer available on this issue'
  if (kind === 'comment') return issue.comments.some(({ id }) => id === Number(number)) ? null : 'in a comment that’s now in Trash'
  const line = issue.done_means.find(({ id }) => id === Number(number))
  if (kind === 'line') return line ? null : 'in a line of Done means that was taken away since'
  if (!line) return 'what you saw, for a line of Done means that was taken away since'
  return line.met_at === null ? null : 'what you saw, for a line of Done means that was shown since'
}

/** The same for an issue that has no page any more: then no draft has its place. */
export function placeInWords(name: string): string {
  if (isReviewNote(name)) return 'a note for an agent in a pull request'
  if (name === WHY) return 'why you wanted to decline this issue'
  if (name.startsWith('opinion ')) return name.endsWith(' time') ? 'a deadline for opinions' : 'a request for opinions'
  if (name.startsWith('plan ')) {
    if (name.endsWith(' means')) return 'requirements for a proposed plan'
    if (name.endsWith(' parts')) return 'sub-issues for a proposed plan'
    return 'the description of a proposed plan'
  }
  if (askOfDraft(name) !== null) return 'an answer to a question'
  const checked = checkOfDraft(name)
  if (checked) return checked.kind === 'check' ? 'what you saw, when you checked it' : 'what is missing, when you checked it'
  const voted = voteOfDraft(name)
  if (voted) return voted.kind === 'why' ? 'your reason for an estimate in a vote' : 'your estimate in a vote'
  if (/^(new )?line\b/.test(name)) return 'in a line of Done means'
  if (/^tick /.test(name)) return 'what you saw, for a line of Done means'
  if (/^comment/.test(name)) return 'in a comment'
  if (name === OUTPUT_COMMENT) return 'in a comment on command output'
  return name === 'title' || name === 'description' ? `in the ${name}` : 'for this issue'
}
