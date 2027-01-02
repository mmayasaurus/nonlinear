// Which pieces stand around the line to write in, and in which order.

import type { ChatPage } from '../../wire/ChatPage.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

export const SHOW_PERMISSIONS = 'chats.show-permissions'
export const AROUND_PREF = 'chats.around'
export const aroundOf = (chat: number) => `chats.around.${String(chat)}`
export const NEVER_PREF = 'chats.hide'
export const hiddenIn = (chat: number) => `chats.hide.${String(chat)}`
export const OWN_PREF = 'chats.suggestions'
export const AT_ONCE_PREF = 'chats.suggestions.send'
export const TIPS_CLOSED_PREF = 'chats.tips.closed'
/** What the owner already does without a tip. Nobody closed those, so they never come back. */
export const TIPS_USED_PREF = 'chats.tips.used'
/** "Hide tips in this chat" stands with the suggestions that are hidden there. */
export const TIPS_HIDDEN = 'tips'
export const TIPS_STARTS_PREF = 'chats.tips.starts'
export const tipIn = (chat: number) => `chats.tip.${String(chat)}`

export const above = [
  { id: 'suggestions', name: 'Suggestions', note: 'Nonlinear uses rules on this Mac to suggest up to three actions.' },
  { id: 'running', name: 'In the background', note: 'Show running commands in chats with project access.' },
  { id: 'changed', name: 'Changed files', note: 'Count the changed files listed in the messages shown.', off: true },
  { id: 'tips', name: 'Tips', note: 'Show a quiet line when a built-in feature can help with what you just asked.' },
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
  const least = all.reduce((n, one) => Math.max(n, one.count), count)
  return { count: least, atLeast: more || all.some((one) => one.count > one.files.length) }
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
export function readAround(raw: JsonValue, showPermissions = true): AroundSet {
  const set = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const lower = pieces(set['below'], below)
  if (raw === null && !showPermissions) {
    for (const one of lower) if (one.id === 'permissions') one.on = false
  }
  return { above: pieces(set['above'], above), below: lower }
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
