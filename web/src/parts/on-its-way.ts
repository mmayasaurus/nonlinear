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

const isGoing = ({ needsYou }: UnsavedOp) => !needsYou
const going = (unsaved: readonly UnsavedOp[]): Op[] => unsaved.filter(isGoing).map(({ op }) => op)

/** What the owner said to a question. `answer` is `null` if it was that the answer which an
    agent passed on isn't theirs. */
export interface AnswerOnItsWay {
  answer: string | null
}

/** The answer to this question that is on its way: for `onItsWay` of a `Question`. */
export function answerOnItsWay(unsaved: readonly UnsavedOp[], ask: number): AnswerOnItsWay | undefined {
  for (const op of going(unsaved)) {
    if (typeof op === 'object' && 'ask_not_needed' in op && op.ask_not_needed.ask === ask) return { answer: 'Not needed any more' }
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

/** What becomes of the next update of a project right now, if it was sent and has no answer yet. */
export function updateOnItsWay(unsaved: readonly UnsavedOp[], project: number): 'publish' | 'keep' | 'discard' | undefined {
  for (const op of going(unsaved)) {
    if (typeof op !== 'object') continue
    if ('owner' in op && typeof op.owner === 'object' && 'discard_update' in op.owner && op.owner.discard_update.project === project) return 'discard'
    if ('draft_update' in op && op.draft_update.project === String(project)) return 'keep'
    if ('owner' in op && typeof op.owner === 'object' && 'publish_update' in op.owner && op.owner.publish_update.project === project) return 'publish'
  }
  return undefined
}

/** Which field something new was written in. The field takes letters while it is on its way, so
    the words can be others by the time that somebody comes back to it. */
function fieldOf(op: Op): string {
  if (typeof op === 'object') {
    if ('say' in op && typeof op.say.room === 'object' && 'issue' in op.say.room) return `comment ${op.say.room.issue}`
    if ('comment' in op) return `comment ${op.comment.id}`
    if ('learn' in op) return `${op.learn.kind} ${String(op.learn.project)}`
    if ('owner' in op && typeof op.owner === 'object') {
      if ('add_project' in op.owner) return `project ${op.owner.add_project.team}`
      if ('add_crew' in op.owner) return 'crew'
      // Whatever claims go along with it: it is the same question.
      if ('trash' in op.owner) return `trash ${op.owner.trash.map(({ kind, id }) => `${kind} ${id}`).join()}`
    }
    if ('window' in op && typeof op.window === 'object') {
      if ('add_account' in op.window) return 'account'
      if ('rename_account' in op.window) return `account ${op.window.rename_account.account.program} ${String(op.window.rename_account.account.id)}`
    }
    // The form about an agent sends whatever was changed in it.
    if ('edit' in op) {
      const [one, ...more] = op.edit
      if (one && more.length === 0 && 'crew' in one.what) return `crew ${String(one.what.crew)}`
    }
  }
  return JSON.stringify(op)
}

/** What is on its way from the same field: a comment, a rule, a new project or agent, a change of
    an agent, the name of an account. For a call that comes from no such field, this very call. */
export function whatIsOnItsWay<T extends UnsavedOp>(unsaved: readonly T[], op: Op): T | undefined {
  const field = fieldOf(op)
  return unsaved.find((one) => isGoing(one) && fieldOf(one.op) === field)
}

export const isOnItsWay = (unsaved: readonly UnsavedOp[], op: Op) => whatIsOnItsWay(unsaved, op) !== undefined
