import type { AskView } from '../../wire/AskView.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { DoneMeans } from '../../wire/DoneMeans.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { WaitingOnYou } from '../../wire/WaitingOnYou.ts'

/** One thing under "Waiting on you". Its `key` stays the same when it is answered, so what is
    open stays open. */
export type WaitingThing =
  /** Nonlinear itself has something to say. */
  | { kind: 'notice'; key: string; ask: AskView }
  | { kind: 'question'; key: string; ask: AskView }
  | { kind: 'check'; key: string; issue: IssueView }
  /** An agent says that the owner answered in chat. It needs no answer. */
  | { kind: 'said'; key: string; ask: AskView }
  /** It doesn't wait any more. */
  | { kind: 'over'; key: string; ask: AskView }

export type WaitingKind = WaitingThing['kind']
export const waitingOrder = ['notice', 'question', 'check', 'said', 'over'] as const
export type WaitingFilter = { agent: string } | { team: string } | { project: number }

/** Filter only the list. Draft recovery and the limit still use every team. */
export function visibleWaiting(asks: readonly AskView[], checks: readonly IssueView[], filter: WaitingFilter | undefined,
  rowOf: (id: string) => Pick<IssueView, 'team' | 'project'> | undefined) {
  if (!filter) return sortWaiting(asks, checks)
  if ('agent' in filter) {
    const { agent } = filter
    return sortWaiting(
      asks.filter((ask) => ask.crew === agent || ask.reported_by === agent || ask.folder?.name === agent),
      checks.filter((issue) => finished(issue).by === agent),
    )
  }
  const matches = (row: Pick<IssueView, 'team' | 'project'> | undefined) =>
    'team' in filter ? row?.team === filter.team : row?.project === filter.project
  return sortWaiting(asks.filter(({ issue }) => issue !== null && matches(rowOf(issue))), checks.filter(matches))
}

export const proofKey = ({ id, version }: Pick<AttachmentView, 'id' | 'version'>) => `${String(id)}:${String(version)}`

const keyOf = (ask: AskView) => `ask-${String(ask.id)}`

function kindOf(ask: AskView): Exclude<WaitingKind, 'check'> {
  // Nobody of the crew asks about a folder, and it is no notice all the same: it has an answer.
  if (ask.folder) return ask.answered_at === null ? 'question' : 'over'
  if (ask.answered_at === null) return ask.issue === null ? 'notice' : 'question'
  // Nobody passes on an answer to a notice.
  return ask.reported_by !== null && ask.issue !== null ? 'said' : 'over'
}

/** Everything there is, by what it is. What waits has the newest first, as the drawings have
    it. What is over has what was over last first. */
export function sortWaiting(asks: readonly AskView[], checks: readonly IssueView[]) {
  const all: Record<WaitingKind, WaitingThing[]> = { notice: [], question: [], check: [], said: [], over: [] }
  const since = (ask: AskView) => ask.answered_at ?? ask.asked_at
  for (const ask of asks.toSorted((a, b) => since(b) - since(a))) {
    const kind = kindOf(ask)
    all[kind].push({ kind, key: keyOf(ask), ask })
  }
  for (const issue of checks.toSorted((a, b) => finished(b).at - finished(a).at)) {
    all.check.push({ kind: 'check', key: `check-${issue.id}`, issue })
  }
  return all
}

/** Zero pauses new work even when nothing waits. */
export function onHold({ waiting, waits_for_me, held_agents }: WaitingOnYou): boolean {
  // A snooze hides an item from the owner, but it still counts towards the limit.
  return held_agents > 0 || (waits_for_me !== null && waiting >= waits_for_me)
}

/** What still waits in this list. The window gets its total from the core. */
export function countWaiting(asks: readonly AskView[], checks: readonly IssueView[]): number {
  return asks.filter((ask) => ask.answered_at === null).length + checks.length
}

/** Since when the oldest of them waits. Nothing if none does. */
export function waitingSince(asks: readonly AskView[], checks: readonly IssueView[]): number | undefined {
  const all = [
    ...asks.filter((ask) => ask.answered_at === null).map((ask) => ask.asked_at),
    ...checks.map((issue) => finished(issue).at),
  ]
  return all.length === 0 ? undefined : Math.min(...all)
}

/** Who finished an issue, what they said about it, and when. The core writes that down as a
    comment of the kind `resolution`, each time that it is finished. So the last one is about
    the work that waits for a check now. A comment of the kind `proof` is none: that is what
    showing something leaves, and what an earlier check of the owner's left. */
export function finished(issue: Pick<IssueView, 'comments' | 'updated_at'>): { by: string | null; said: string; at: number; finishedAt: number; outside: boolean } {
  const last = issue.comments.findLast(({ kind }) => kind === 'resolution')
  // `finishedAt` names the check, and the words that are written about it. An issue that
  // doesn't say when it was finished has one name for as long as that is so: the time of
  // its last change would move with every comment, and take the words out of their field.
  return last
    ? { by: last.author, said: last.body, at: last.at, finishedAt: last.at, outside: last.outside }
    : { by: null, said: '', at: issue.updated_at, finishedAt: 0, outside: false }
}

/** The answer that the core writes down when an agent passes one on without saying it. */
const NO_WORDS = 'Answered in chat'

/** Whether an agent passed on that there was an answer, and not what it was. Then the words
    that stand there are the program's, and nobody may confirm them as the owner's. */
export function saidNothing(ask: Pick<AskView, 'answer' | 'reported_by'>): boolean {
  return ask.reported_by !== null && (ask.answer ?? '').trim() === NO_WORDS
}

/** What waits, in the order of the page: what the focus goes to after an answer. The next one
    below, else the nearest one above. Nothing if nothing else waits. */
export function nextWaiting(order: readonly WaitingThing[], after: string): string | undefined {
  const waits = ({ kind }: WaitingThing) => kind === 'notice' || kind === 'question' || kind === 'check'
  const at = order.findIndex(({ key }) => key === after)
  return [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0)).reverse()].find((one) => one.key !== after && waits(one))?.key
}

/** The owner's answer to a notice, which only closes it. */
export const CLOSED = 'You closed it.'

/** A notice in two parts: what happened, which is its first sentence, and what to do. `non` prints
    the same words with a straight apostrophe. Here it is curly, like everywhere in the window, but
    never in what could be the name of a file. */
export function noticeOf(notice: string): { what: string; advice: string } {
  const text = notice.replace(/n't\b|\b(?:it|there|that|you|we|they)'(?:s|re|ve|ll|d)\b/gi, (word) => word.replace("'", '’'))
  const end = /[.!?](?=\s)/.exec(text)
  if (!end) return { what: text.replace(/\.$/, ''), advice: '' }
  return { what: text.slice(0, end.index + (end[0] === '.' ? 0 : 1)), advice: text.slice(end.index + 1).trim() }
}

/** Which agent wrote the lines of "Done means", as `non view` says it: the owner accepts work by
    them, so nobody may take an agent's words for the owner's. `all` wrote every one of them.
    Else `of` says it of one line. Nothing is said of the owner's own lines, nor of an issue from
    outside, which says that of all of its words. */
export function whoWrote({ done_means, created_by, outside }: Pick<IssueView, 'done_means' | 'created_by' | 'outside'>) {
  const of = ({ written_by }: Pick<DoneMeans, 'written_by'>) => {
    const by = written_by ?? created_by
    return outside || by === 'owner' || by === 'system' ? undefined : by
  }
  const [first, ...others] = done_means.map(of)
  const all = others.every((one) => one === first) ? first : undefined
  return { all, of: all === undefined ? of : () => undefined }
}
