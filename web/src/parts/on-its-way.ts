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
  return isOnItsWay(unsaved, { comment: { id: issue, body: '' } })
}

/** Which field something new was written in. The field takes letters while it is on its way, so
    the words can be others by the time that somebody comes back to it. */
function fieldOf(op: Op): string {
  if (typeof op === 'object') {
    if ('comment' in op) return `comment ${op.comment.id}`
    if ('learn' in op) return `${op.learn.kind} ${String(op.learn.project)}`
    if ('owner' in op && typeof op.owner === 'object' && 'add_project' in op.owner) return `project ${op.owner.add_project.team}`
  }
  return JSON.stringify(op)
}

/** Whether something from the same field is on its way: a comment, a rule, a new project. For a
    call that comes from no such field, whether this very call is. */
export function isOnItsWay(unsaved: readonly UnsavedOp[], op: Op): boolean {
  const field = fieldOf(op)
  return going(unsaved).some((one) => fieldOf(one) === field)
}
