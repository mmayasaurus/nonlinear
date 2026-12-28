import type { Op } from '../wire/Op.ts'

// What was sent and has no answer yet. A box knows that of itself only for as long as it is on
// the page. Whoever looks at something else and comes back has a new one, which knows nothing.
// So it asks the store, which knows it as long as the window is open.

/** A change that the server doesn't have, as `useUnsaved()` of the store lists it. */
export interface UnsavedOp {
  op: Op
  /** It doesn't go by itself any more: the server said no, for example. */
  needsYou: boolean
}

const going = (unsaved: readonly UnsavedOp[]): Op[] => unsaved.flatMap(({ op, needsYou }) => (needsYou ? [] : [op]))

/** What the owner said to a question. `answer` is `null` if it was that the answer which an
    agent passed on isn't theirs. */
export interface AnswerOnItsWay {
  answer: string | null
}

/** The answer to this question that is on its way: for `onItsWay` of a `Question`. */
export function answerOnItsWay(unsaved: readonly UnsavedOp[], ask: number): AnswerOnItsWay | undefined {
  for (const op of going(unsaved)) {
    if (typeof op === 'string' || !('owner' in op) || typeof op.owner === 'string') continue
    if ('answer' in op.owner && op.owner.answer.ask === ask) return { answer: op.owner.answer.answer }
    if ('reject_report' in op.owner && op.owner.reject_report.ask === ask) return { answer: null }
  }
  return undefined
}

export interface CheckOnItsWay {
  pass: boolean
  text: string
}

/** The check of this issue that is on its way: for `onItsWay` of a `Verdict`. */
export function checkOnItsWay(unsaved: readonly UnsavedOp[], issue: string): CheckOnItsWay | undefined {
  for (const op of going(unsaved)) {
    if (typeof op === 'object' && 'check' in op && op.check.id === issue) return { pass: op.check.pass, text: op.check.text }
  }
  return undefined
}

/** The field takes more letters while the first comment waits for an answer. */
export function commentOnItsWay(unsaved: readonly UnsavedOp[], issue: string): boolean {
  return going(unsaved).some((op) => typeof op === 'object' && 'comment' in op && op.comment.id === issue)
}

/** A comment goes by its issue. Other calls, such as adding a rule, go by what was sent. */
export function isOnItsWay(unsaved: readonly UnsavedOp[], op: Op): boolean {
  if (typeof op === 'object' && 'comment' in op) return commentOnItsWay(unsaved, op.comment.id)
  const named = JSON.stringify(op)
  return going(unsaved).some((one) => JSON.stringify(one) === named)
}
