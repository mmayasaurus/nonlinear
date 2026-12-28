import type { AskView } from '../../wire/AskView.ts'
import type { IssueView } from '../../wire/IssueView.ts'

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

const keyOf = (ask: AskView) => `ask-${String(ask.id)}`

function kindOf(ask: AskView): Exclude<WaitingKind, 'check'> {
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

/** How many things need the owner: the number in the sidebar, on the icon and in the menu bar.
    All of them take it from here, so that it is the same everywhere. An answer that an agent
    passed on isn't in it. */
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
export function finished(issue: Pick<IssueView, 'comments' | 'updated_at'>): { by: string | null; said: string; at: number; outside: boolean } {
  const last = issue.comments.findLast(({ kind }) => kind === 'resolution')
  return last
    ? { by: last.author, said: last.body, at: last.at, outside: last.outside }
    : { by: null, said: '', at: issue.updated_at, outside: false }
}

/** A choice: what is answered with it is its first line, and the rest explains it. */
export function choiceOf(text: string): { answer: string; explained: string } {
  const [answer = '', ...rest] = text.trim().split(/\r?\n/)
  return { answer: answer.trim(), explained: rest.join('\n').trim() }
}

/** Whether the agent would take this choice. Only the first lines count. */
export function isPick(choice: string, pick: string | null): boolean {
  return pick !== null && choiceOf(choice).answer === choiceOf(pick).answer
}

/** A notice in two parts: what happened, which is its first sentence, and what to do. */
export function noticeOf(text: string): { what: string; advice: string } {
  const end = /[.!?](?=\s)/.exec(text)
  if (!end) return { what: text.replace(/\.$/, ''), advice: '' }
  return { what: text.slice(0, end.index + (end[0] === '.' ? 0 : 1)), advice: text.slice(end.index + 1).trim() }
}
