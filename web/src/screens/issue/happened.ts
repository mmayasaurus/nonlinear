import { dayInWords } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { CommentView } from '../../wire/CommentView.ts'
import type { Handoff } from '../../wire/Handoff.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { PairView } from '../rooms/made-of.ts'
import { roomKey } from '../rooms/words.ts'
import { knownInWords, whoDid } from '../history/past.ts'

/** One thing under "Activity". */
export type Happened = { key: string; at: number; by: string } & (
  | { is: 'change'; says: string; outside: boolean; byPerson: boolean; texts: number | undefined }
  | { is: 'comment'; comment: CommentView; title: string | null }
  | { is: 'ask'; ask: AskView }
  | { is: 'handoff'; handoff: Handoff; title: string }
  | { is: 'review'; issue: string; pull: number; says: string }
  | { is: 'talk'; talk: PairView }
)

/** What happened on one day, the oldest day first. */
export interface OneDay {
  /** Such as `2026-12-26`. */
  day: string
  at: number
  all: Happened[]
}

/** The owner is "You", and the server itself is Nonlinear. */
export const called = whoDid

/** Whose it is, inside a sentence. */
const whose = (by: string) => (by === 'owner' ? 'your' : `${called(by)}’s`)

/** A comment, a question and a handoff show themselves, with all their words. */
const showsItself = new Set(['issue.reaction', 'comment.add', 'ask.new', 'ask.answer', 'ask.report'])
/** What only keeps the books. Nobody did it to the issue. */
const booksOnly = new Set(['ask.told', 'ask.over', 'claim.told', 'issue.order'])

/** Everything that happened to an issue, in one line of time, the newest last. What stands in
    `history` and also shows itself comes once. The talks of two agents about it stand where the
    last word of each was said. */
export function whatHappened(
  { comments, asks, handoffs }: Pick<IssueView, 'comments' | 'asks' | 'handoffs'>,
  history: readonly HistoryLine[],
  talks: readonly PairView[] = [],
): OneDay[] {
  // An imported line or an undo can share a time with a comment without being its verdict.
  const checks = new Map(history.filter(({ what, imported }) => !imported && (what === 'check.pass' || what === 'check.fail')).map((line) => [line.at, line]))
  const verdictOf = (comment: CommentView) => {
    const check = checks.get(comment.at)
    return !comment.author_is_person && check?.by === comment.author ? check : undefined
  }
  const withFile = new Set(comments.filter(({ attachment, gone_file: gone }) => attachment ?? gone).map(({ at }) => at))
  // Sending an issue back leaves the same words as a comment and as a handoff.
  const left = handoffs.filter(({ at }) => checks.get(at)?.what !== 'check.fail')
  const leftAt = new Set(handoffs.map(({ at }) => at))

  const all: Happened[] = [
    ...comments.map((comment): Happened => ({
      is: 'comment',
      key: `comment ${String(comment.id)}`,
      at: comment.at,
      by: comment.author,
      comment,
      title: titleOf(comment, verdictOf(comment)?.what),
    })),
    ...asks.map((ask): Happened => ({
      is: 'ask',
      key: `ask ${String(ask.id)}`,
      at: ask.asked_at,
      by: ask.crew ?? 'system',
      ask,
    })),
    ...left.map((handoff): Happened => ({
      is: 'handoff',
      key: `handoff ${String(handoff.at)} ${handoff.by}`,
      at: handoff.at,
      by: handoff.by,
      handoff,
      title: handoff.automatic
        ? `${whoseBegins(handoff.by)} claim ended. This is what it had said last`
        : `${called(handoff.by)} left a handoff`,
    })),
    ...talks.flatMap((talk): Happened[] => {
      const last = talk.said.at(-1)
      return last ? [{ is: 'talk', key: `talk ${roomKey(talk.room)}`, at: last.at, by: talk.between[0], talk }] : []
    }),
    ...history.flatMap((line): Happened[] => {
      const { what, at, by, event, outside } = line
      if (what === 'pull.comments' && line.review !== undefined && line.issue && line.after) {
        return [{ is: 'review', at, by, key: `event ${String(event)}`, issue: line.issue, pull: line.review, says: line.after }]
      }
      if (showsItself.has(what) || booksOnly.has(what)) return []
      if (what === 'attachment.add' && withFile.has(at)) return []
      if ((what === 'handoff.add' || what === 'claim.end') && leftAt.has(at)) return []
      if (what.startsWith('check.') && comments.some((comment) => verdictOf(comment) === line)) return []
      // Without a line it is what somebody said when they finished, and that is a comment.
      if (what === 'proof.add' && !line.after?.startsWith('Line ')) return []
      return [{ is: 'change', key: `event ${String(event)}`, at, by, says: sentence(line), outside, byPerson: line.by_person, texts: line.more_text ? event : undefined }]
    }),
  ]
  const days: OneDay[] = []
  // Sorting keeps the order of what came at the same moment, and `history` has the newest first.
  for (const one of all.reverse().sort((a, b) => a.at - b.at)) {
    const day = dayAt(one.at)
    const last = days.at(-1)
    if (last?.day === day) last.all.push(one)
    else days.push({ day, at: one.at, all: [one] })
  }
  return days
}

const whoseBegins = (by: string) => (by === 'owner' ? 'Your' : whose(by))

/** What stands beside the name of whoever wrote it. `null`: only the name. */
function titleOf({ author, kind, check_mark: mark }: CommentView, check: string | undefined): string | null {
  if (mark !== null) return `${called(author)} ${kind === 'proof' ? 'checked it' : 'sent it back'} (${mark})`
  if (check === 'check.pass') return `${called(author)} accepted it`
  if (check === 'check.fail') return `${called(author)} sent it back`
  if (kind === 'resolution') return `${called(author)} finished it`
  if (kind === 'proof') return `${called(author)} showed that it works`
  return null
}

const quoted = (text: string) => `“${text}”`

/** What each field is called in a sentence. */
const fields: Record<string, string> = {
  'issue.type': 'type',
  'issue.area': 'area',
  'issue.priority': 'priority',
  'issue.estimate': 'estimate',
  'issue.project': 'project',
  'issue.milestone': 'milestone',
  'issue.status': 'status',
  'issue.starts_on': 'start date',
  'issue.due_on': 'due date',
}
const levels: Record<string, string> = { checks: 'checks', agent: 'another agent', owner: 'you' }

/** One change as a sentence that begins with who did it. */
export function sentence(line: HistoryLine): string {
  const { what, by, before, after, at } = line
  const who = called(by)
  if (line.imported && what === 'assigned') {
    if (after) return by === 'system' ? `Assigned to ${after} before the import` : `${who} assigned it to ${after}`
    return by === 'system' ? 'Assigned before the import' : `${who} assigned it`
  }
  const field = fields[what] ?? (line.imported ? fields[`issue.${what}`] : undefined)
  if (field) {
    const [from, to] = [before, after].map((value) =>
      value !== null && (what === 'issue.starts_on' || what === 'issue.due_on' || (line.imported && (what === 'due_on' || what === 'starts_on')))
        ? dayInWords(value, dayAt(at), 'plain') || value
        : value,
    )
    if (from && to) return `${who} changed the ${field} from ${from} to ${to}`
    if (to) return `${who} set the ${field} to ${to}`
    return from ? `${who} took away the ${field}, which was ${from}` : `${who} changed the ${field}`
  }
  const kind = line.imported && (what === 'title' || what === 'description') ? `issue.${what}` : what
  switch (kind) {
    case 'issue.create':
      return `${who} created this issue`
    case 'claim.start':
      return after?.endsWith(', to check it') ? `${who} claimed the issue for review` : `${who} claimed it`
    case 'claim.end': {
      if (by === 'owner' && before) return `You ended ${before}’s claim`
      return `${before ?? who}’s claim ended${after ? `. ${after}` : ''}`
    }
    case 'claim.override':
      return `${who} claimed it although it is blocked${after ? ` by ${after}` : ''}`
    case 'issue.title':
      return before && after ? `${who} changed the title from ${quoted(before)} to ${quoted(after)}` : `${who} changed the title`
    case 'issue.description':
      return before ? `${who} changed the description` : `${who} wrote the description`
    case 'issue.stuck':
      return after ? `${who} said that it is stuck: ${quoted(after)}` : `${who} cleared the stuck flag`
    case 'issue.flag':
      return after ? `${who} put ${by === 'owner' ? 'your' : 'a'} flag on it` : `${who} removed the flag`
    case 'issue.label':
      return onOrOff(who, before, after, ['added the label', 'took off the label'])
    case 'issue.owners':
      return onOrOff(who, before, after, ['added as an owner:', 'took away as an owner:'], people)
    case 'issue.done_means':
      return `${who} changed the requirements under “Done means”`
    case 'issue.touches':
      return after ? `${who} listed the affected files: ${after}` : `${who} cleared the list of affected files`
    case 'issue.parent':
      if (!after) return `${who} took it out of ${before ?? 'the issue it belonged to'}`
      return `${who} made it a part of ${after}`
    case 'issue.proof_level':
      return after ? `${who} chose who checks it: ${levels[after] ?? after}` : `${who} switched to the team’s review rules`
    case 'issue.relate':
      return `${who} linked another issue${after ? `: ${after}` : ''}`
    case 'issue.unrelate':
      return `${who} removed an issue link${before ? `: ${before}` : ''}`
    case 'issue.team':
      return before && after ? `${who} moved it to another team. It was ${before}, and is ${after} now` : `${who} moved it to another team`
    case 'attachment.add':
      return `${who} added a file${after ? `: ${after}` : ''}`
    case 'proof.add':
      return `${who} marked a requirement as met. ${after ?? ''}`.trim()
    case 'comment.body':
      return `${who} changed a comment`
    case 'handoff.add':
      return `${who} left a handoff`
    case 'ask.reopen':
      return `${who} said that this wasn’t ${by === 'owner' ? 'your' : 'the'} answer, so the question is open again`
    default:
      // What this page says no better than the history is said as it is there. A newer server can
      // know more than both. Nothing goes without a word.
      return knownInWords(line) ?? `${who} made another change. See History`
  }
}

const people = (names: string) =>
  names
    .split(', ')
    .map((name) => (name === 'owner' ? 'you' : name))
    .join(', ')

/** What came on is in `after`, and what came off in `before`. */
function onOrOff(
  who: string,
  off: string | null,
  on: string | null,
  [added, taken]: readonly [string, string],
  say: (names: string) => string = quoted,
): string {
  const both = [on && `${added} ${say(on)}`, off && `${taken} ${say(off)}`].filter(Boolean).join(', and ')
  return `${who} ${both || 'changed it'}`
}
