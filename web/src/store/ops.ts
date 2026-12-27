import type { Change } from '../wire/Change.ts'
import type { Field } from '../wire/Field.ts'
import type { Op } from '../wire/Op.ts'
import type { What } from '../wire/What.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'

// What a call is about, and what of it can be changed before it is sent.

function placeOf(op: Op) {
  return typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'place' in op.owner
    ? op.owner.place
    : undefined
}

export function prefOf(op: Op) {
  return typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'set_pref' in op.window
    ? op.window.set_pref
    : undefined
}

/** What the name of a draft begins with. The server keeps those apart from the choices. */
export const DRAFT = 'draft.'
export const isDraftKey = (key: string) => key.startsWith(DRAFT)

export const prefThing = (key: string) => `pref ${key}`

/** What it changes. Of two that change the same thing, one goes after the other. */
export function thingsOf(op: Op): string[] {
  const pref = prefOf(op)
  return pref ? [prefThing(pref.key)] : changesOf(op).map(({ what }) => JSON.stringify(what))
}

/** The issues that look different once this is done. */
export function issuesOf(op: Op): string[] {
  return changesOf(op).flatMap(({ what }) => ('issue' in what ? [what.issue] : []))
}

/** What else of the window looks different once this is done. */
export function moreOf(op: Op): 'basics' | 'drafts' | undefined {
  const pref = prefOf(op)
  if (pref) return isDraftKey(pref.key) ? 'drafts' : 'basics'
  return changesOf(op).some(({ what }) => !('issue' in what)) ? 'basics' : undefined
}

/** Each field that it changes, with what it expects to find there. A card that is dragged is a
    change of its status. */
export function changesOf(op: Op): { what: What; change: Change }[] {
  const found: { what: What; change: Change }[] = []
  eachChange(op, (change, what) => {
    found.push({ what, change })
    return change
  })
  return found
}

/** The same call with other changes in it. */
export function eachChange(op: Op, make: (change: Change, what: What) => Change): Op {
  const place = placeOf(op)
  if (place) {
    const { id, from, status } = place
    const made = make({ field: 'status', from, to: status }, { issue: id })
    return typeof made.from === 'number' && typeof made.to === 'number'
      ? { owner: { place: { ...place, from: made.from, status: made.to } } }
      : op
  }
  if (typeof op === 'string' || !('edit' in op)) return op
  return { edit: op.edit.map(({ what, changes }) => ({ what, changes: changes.map((one) => make(one, what)) })) }
}

/** Fields in which somebody writes sentences. Such a value is worth keeping. */
const typed: ReadonlySet<Field> = new Set<Field>(['title', 'description', 'goal', 'agreement', 'strengths', 'text', 'body'])
export const isTyped = (field: Field) => typed.has(field)

/** What the server says is there, in the form in which an edit expects it. Three are others:
    see `CoreError::Changed` in crates/core/src/error.rs. */
export function asFrom(field: Field, now: JsonValue): JsonValue {
  const has = typeof now === 'object' && now !== null && !Array.isArray(now) ? now : undefined
  switch (field) {
    case 'status':
      return has?.['status'] ?? now
    case 'flagged':
      return has ? true : now
    case 'labels':
    case 'owners':
      return null
    default:
      return now
  }
}

/** One below the other. Those of one line stay one line. */
export function bothTexts(there: string, mine: string, field: Field): string {
  return field === 'title' ? `${there} ${mine}` : `${there.trimEnd()}\n\n${mine}`
}
