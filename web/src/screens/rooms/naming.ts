import { asksFor, fits, namesIn } from '../../parts/pieces.ts'
import type { AgentNow, Name, RoomId } from './made-of.ts'

// Whom a message is for, while it is being written. A name counts if it was taken from the list,
// or typed letter by letter. One that came along with a pasted text names nobody.

/** Somebody who can be named, by the words that stand in the text. */
export interface CanBeNamed {
  key: string
  name: Name
  /** What stands behind the @. */
  label: string
  agent?: AgentNow
}

/** Everybody who can be named in this room, in the order of the list. */
export function whoCanBeNamed(room: RoomId, here: readonly AgentNow[], others: readonly AgentNow[]): { special: CanBeNamed[]; here: CanBeNamed[]; others: CanBeNamed[] } {
  if (typeof room === 'object' && ('pair' in room || 'one' in room)) return { special: [], here: [], others: [] }
  const one = (agent: AgentNow): CanBeNamed => ({ key: `crew ${String(agent.id)}`, name: { crew: agent.id }, label: agent.name, agent })
  const holder: CanBeNamed[] = typeof room === 'object' && 'issue' in room ? [{ key: 'holder', name: 'holder', label: `Whoever has ${room.issue}` }] : []
  return {
    special: [...holder, { key: 'everybody', name: 'everybody', label: 'Everybody here' }],
    here: here.map(one),
    others: others.filter(({ id }) => !here.some((agent) => agent.id === id)).map(one),
  }
}

/** The labels that count, as the draft beside the words keeps them: one on each line. */
export const readGiven = (draft: string): string[] => draft.split('\n').filter((label) => label !== '')
export const writeGiven = (labels: readonly string[]): string => labels.join('\n')

/** What counts after the text has changed: those that counted before and are still there, and
    those that were typed just now. `typed`: the change came by the keys, and not with something
    that was pasted or dropped. */
export function givenAfter(before: { text: string; given: readonly string[] }, text: string, typed: boolean, labels: readonly string[]): string[] {
  const now = namesIn(text, labels)
  if (!typed) return now.filter((label) => before.given.includes(label))
  const had = namesIn(before.text, labels)
  return now.filter((label) => before.given.includes(label) || !had.includes(label))
}

/** The list behind an @: what shows for what is typed so far. Who is named already is left out. */
export function choicesFor(text: string, caret: number, can: readonly CanBeNamed[], given: readonly string[]): { at: number; typed: string; keys: string[] } | null {
  const asks = asksFor(text, caret)
  if (!asks) return null
  // The name that is just being typed out has to stay in the list until it is taken.
  const elsewhere = `${text.slice(0, asks.at)} ${text.slice(caret)}`
  const named = namesIn(elsewhere, can.map(({ label }) => label)).filter((label) => given.includes(label))
  const keys = can.filter(({ label }) => !named.includes(label) && fits(label, asks.typed)).map(({ key }) => key)
  return keys.length === 0 ? null : { ...asks, keys }
}

/** The text with a name in the place of what was typed, and where the caret stands then. */
export function withName(text: string, at: number, caret: number, label: string): { text: string; caret: number } {
  const after = text.slice(caret)
  const gap = /^\s/.test(after) ? '' : ' '
  return { text: `${text.slice(0, at)}@${label}${gap}${after}`, caret: at + 1 + label.length + 1 }
}
