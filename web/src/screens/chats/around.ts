// Which pieces stand around the line to write in, and in which order.

import type { ChatPage } from '../../wire/ChatPage.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

export const AROUND_PREF = 'chats.around'
export const aroundOf = (chat: number) => `chats.around.${String(chat)}`
export const NEVER_PREF = 'chats.hide'
export const hiddenIn = (chat: number) => `chats.hide.${String(chat)}`
export const OWN_PREF = 'chats.suggestions'
export const AT_ONCE_PREF = 'chats.suggestions.send'

export const above = [
  { id: 'suggestions', name: 'Suggestions', note: 'Up to three things that fit right now. Nonlinear picks them by rules on this Mac.' },
  { id: 'running', name: 'In the background', note: 'Commands that are still running, in chats that work in a project.' },
  { id: 'changed', name: 'Changed files', note: 'All files that this chat changed.', off: true },
] as const
export const below = [
  { id: 'project', name: 'Project' },
  { id: 'branch', name: 'Branch and folder' },
  { id: 'permissions', name: 'Permissions', note: '“Go ahead” always shows.' },
  { id: 'context', name: 'Context used' },
] as const

export type AboveId = (typeof above)[number]['id']
export type BelowId = (typeof below)[number]['id']
export interface Piece<K extends string> { id: K; on: boolean }
export interface AroundSet { above: Piece<AboveId>[]; below: Piece<BelowId>[] }

function pieces<K extends string>(raw: JsonValue | undefined, all: readonly { id: K; off?: boolean }[]): Piece<K>[] {
  const kept = (Array.isArray(raw) ? raw : []).flatMap((one) => {
    if (!Array.isArray(one)) return []
    const known = all.find(({ id }) => id === one[0])
    return known && typeof one[1] === 'boolean' ? [{ id: known.id, on: one[1] }] : []
  })
  const unique = kept.filter(({ id }, i) => kept.findIndex((one) => one.id === id) === i)
  return [...unique, ...all.filter(({ id }) => !unique.some((one) => one.id === id)).map(({ id, off }) => ({ id, on: off !== true }))]
}

/** How many files the replies of a chat changed, a file that two of them changed once. There can be
    more in messages that aren't loaded, and in a list that came only in part. */
export function changedFiles({ said, more }: Pick<ChatPage, 'said' | 'more'>) {
  const all = said.flatMap(({ turn_use }) => turn_use?.changed ?? [])
  const count = new Set(all.flatMap(({ files }) => files.map(({ path }) => path))).size
  return { count, atLeast: more || all.some((one) => one.count > one.files.length) }
}

/** A press on a suggestion that sends at once goes the way of every message, so nothing happens
    while one is on its way. Where the field couldn't send, its words wait in the field. */
export function suggestWords(words: string, { sends, guard, say, write }: {
  sends: boolean
  guard: { run: (start: () => unknown) => boolean }
  say: (words: string) => unknown
  write: (words: string) => void
}) {
  if (sends) guard.run(() => say(words))
  else write(words)
}

/** The saved order first. A piece that is newer than what was saved stands behind it, as it is at
    first, and one that this version doesn't know is left out. */
export function readAround(raw: JsonValue): AroundSet {
  const set = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return { above: pieces(set['above'], above), below: pieces(set['below'], below) }
}

export const keepAround = ({ above, below }: AroundSet): JsonValue => ({
  above: above.map(({ id, on }) => [id, on]),
  below: below.map(({ id, on }) => [id, on]),
})

export function moved<K extends string>(all: readonly Piece<K>[], id: string, to: string, place: 'before' | 'after'): Piece<K>[] {
  const one = all.find((piece) => piece.id === id)
  if (!one || id === to) return [...all]
  const rest = all.filter((piece) => piece.id !== id)
  const at = rest.findIndex((piece) => piece.id === to)
  return at < 0 ? [...all] : rest.toSpliced(place === 'before' ? at : at + 1, 0, one)
}

/** What stands around the field changes between two turns and never under somebody who types.
    `turn`: another one after each answer. `held`: what showed last. */
export function holds<T>(held: { turn: string; shows: T } | undefined, turn: string, isTyping: boolean, now: T): { turn: string; shows: T } {
  if (held && (isTyping || held.turn === turn)) return held
  return { turn, shows: now }
}
