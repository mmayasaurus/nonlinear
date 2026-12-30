import { isTooLongForNames, namesNobody } from '../../parts/markdown.tsx'
import { asksFor, fits, mentionsIn, sameName, type Piece } from '../../parts/pieces.ts'
import type { AgentNow, Name, RoomId } from './made-of.ts'

// Whom a message is for, while it is being written. A name counts if it was taken from the list,
// or typed letter by letter. One that came along with a pasted text names nobody. Each place in
// the text keeps who was chosen by identity (`key`), not by display label.

/** Somebody who can be named, by the words that stand in the text. */
export interface CanBeNamed {
  key: string
  name: Name
  /** What stands behind the @. */
  label: string
  agent?: AgentNow
}

/** One place in the text where somebody was named: where the `@` stands, and who (`CanBeNamed.key`). */
export interface Mention {
  at: number
  key: string
}

/** How a chosen mention is kept in the draft beside the words: its distance from the end of the
    text, so that sending the beginning of the text leaves what was written after it in place. */
export interface KeptMention {
  tail: number
  key: string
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

const labelsOf = (can: readonly CanBeNamed[]): string[] => [...new Set(can.map(({ label }) => label))]

/** When somebody types a name out by hand and an agent shares a label with a special choice such as
    "Everybody here", the agent is meant — never everybody by accident. */
function defaultKey(label: string, can: readonly CanBeNamed[]): string | undefined {
  return (can.find((one) => one.agent !== undefined && sameName(one.label, label)) ?? can.find((one) => sameName(one.label, label)))?.key
}

/** The chosen mentions as the draft beside the words keeps them: `tail\tkey`, one on each line. */
export function readGiven(draft: string): KeptMention[] {
  const kept: KeptMention[] = []
  for (const line of draft.split('\n')) {
    const tab = line.indexOf('\t')
    if (tab <= 0) continue
    const tail = Number(line.slice(0, tab))
    const key = line.slice(tab + 1)
    if (Number.isInteger(tail) && tail > 0 && key !== '') kept.push({ tail, key })
  }
  return kept
}

export function writeGiven(text: string, given: readonly Mention[]): string {
  const unique = new Map<number, string>()
  for (const { at, key } of given) {
    if (at >= 0 && at < text.length && key !== '') unique.set(at, key)
  }
  return [...unique]
    .toSorted(([a], [b]) => a - b)
    .map(([at, key]) => `${String(text.length - at)}\t${key}`)
    .join('\n')
}

/** Those kept mentions that still stand at their place in `text` for someone in `can`. */
export function resolveGiven(text: string, kept: readonly KeptMention[], can: readonly CanBeNamed[]): Mention[] {
  if (kept.length === 0 || text === '') return []
  const byKey = new Map(can.map((one) => [one.key, one]))
  const hits = new Map(mentionsIn(text, labelsOf(can)).map((hit) => [hit.at, hit]))
  const found = new Map<number, string>()
  for (const { tail, key } of kept) {
    const at = text.length - tail
    const one = byKey.get(key)
    const hit = hits.get(at)
    if (one && hit && sameName(hit.name, one.label)) found.set(at, key)
  }
  return [...found].toSorted(([a], [b]) => a - b).map(([at, key]) => ({ at, key }))
}

/** What counts after the text has changed: those occurrences that counted before and survived keep
    their identity, and any occurrence created or completed by typing counts by itself. `typed`: the
    change came by the keys, and not with something that was pasted or dropped. */
export function givenAfter(
  before: { text: string; given: readonly Mention[] },
  text: string,
  typed: boolean,
  can: readonly CanBeNamed[],
  caret?: number,
): Mention[] {
  const labels = labelsOf(can)
  const nowHits = mentionsIn(text, labels)
  if (nowHits.length === 0) return []
  const wasHits = mentionsIn(before.text, labels)
  const wasByAt = new Map(wasHits.map((hit) => [hit.at, hit]))
  const byKey = new Map(can.map((one) => [one.key, one]))
  const { from, beforeEnd, nowEnd, delta } = editSpan(before.text, text, caret)

  const survived = new Map<number, string>()
  for (const { at, key } of before.given) {
    const one = byKey.get(key)
    const oldHit = wasByAt.get(at)
    if (!one || !oldHit || !sameName(oldHit.name, one.label)) continue
    const mapped = oldHit.end <= from ? at : at >= beforeEnd ? at + delta : null
    if (mapped !== null) survived.set(mapped, key)
  }

  const next: Mention[] = []
  for (const hit of nowHits) {
    const existing = survived.get(hit.at)
    if (existing !== undefined) {
      const one = byKey.get(existing)
      if (one && sameName(hit.name, one.label)) {
        next.push({ at: hit.at, key: existing })
        continue
      }
    }
    if (!typed) continue
    // If this exact occurrence already stood untouched (and unchosen) before, typing elsewhere doesn't promote it.
    const oldAt = hit.end <= from ? hit.at : hit.at >= nowEnd ? hit.at - delta : null
    const oldHit = oldAt === null ? undefined : wasByAt.get(oldAt)
    if (oldHit && sameName(oldHit.name, hit.name)) continue
    const key = defaultKey(hit.name, can)
    if (key !== undefined) next.push({ at: hit.at, key })
  }
  return next
}

/** Puts a chosen recipient into the text, keeping its identity and shifting any mentions behind it. */
export function takenAfter(
  before: { text: string; given: readonly Mention[] },
  at: number,
  caret: number,
  one: CanBeNamed,
  can: readonly CanBeNamed[],
): { text: string; caret: number; given: Mention[] } {
  const next = withName(before.text, at, caret, one.label)
  const delta = next.text.length - before.text.length
  const wasByAt = new Map(mentionsIn(before.text, labelsOf(can)).map((hit) => [hit.at, hit]))
  const shifted: KeptMention[] = []
  for (const prior of before.given) {
    const oldHit = wasByAt.get(prior.at)
    if (oldHit && oldHit.end <= at) shifted.push({ tail: next.text.length - prior.at, key: prior.key })
    else if (prior.at >= caret) shifted.push({ tail: next.text.length - (prior.at + delta), key: prior.key })
  }
  shifted.push({ tail: next.text.length - at, key: one.key })
  return { ...next, given: resolveGiven(next.text, shifted, can) }
}

export interface Written {
  pieces: Piece[]
  chosen: CanBeNamed[]
  active: Mention[]
  tooLong: boolean
}

/** What of `text` really names somebody: only the chosen occurrences outside code and links. When
    the text is too long to read in time, nobody is named and `tooLong` is true. */
export function writtenOf(text: string, given: readonly Mention[], can: readonly CanBeNamed[]): Written {
  const plain: Piece[] = text === '' ? [] : [{ is: 'text', text }]
  if (given.length === 0) return { pieces: plain, chosen: [], active: [], tooLong: isTooLongForNames(text) }
  const byKey = new Map(can.map((one) => [one.key, one]))
  const hitByAt = new Map(mentionsIn(text, labelsOf(can)).map((hit) => [hit.at, hit]))
  const matched = given.flatMap(({ at, key }) => {
    const one = byKey.get(key)
    const hit = hitByAt.get(at)
    return one && hit && sameName(hit.name, one.label) ? [{ at, end: hit.end, one }] : []
  })
  if (matched.length === 0) return { pieces: plain, chosen: [], active: [], tooLong: isTooLongForNames(text) }
  const quiet = namesNobody(text)
  if (quiet === null) return { pieces: plain, chosen: [], active: [], tooLong: true }

  const activeHits = matched.filter(({ at, end }) => !quiet.some(([begins, ends]) => at < ends && end > begins))
  const pieces: Piece[] = []
  const seen = new Set<string>()
  const chosen: CanBeNamed[] = []
  const active: Mention[] = []
  let from = 0
  for (const { at, end, one } of activeHits) {
    if (at < from) continue
    if (at > from) pieces.push({ is: 'text', text: text.slice(from, at) })
    pieces.push({ is: 'name', text: text.slice(at, end), name: one.label })
    active.push({ at, key: one.key })
    if (!seen.has(one.key)) {
      seen.add(one.key)
      chosen.push(one)
    }
    from = end
  }
  if (from < text.length) pieces.push({ is: 'text', text: text.slice(from) })
  return { pieces, chosen, active, tooLong: false }
}

/** The text in its pieces. In code and in a link nobody is named, as the message shows it later. */
export const piecesWritten = (text: string, given: readonly Mention[], can: readonly CanBeNamed[]): Piece[] => writtenOf(text, given, can).pieces

/** Which line of the list is marked first: whoever is typed out whole (an agent before a special
    choice with the same label), or else an agent. Never everybody by itself: that uses the plan of
    all of them. */
export function firstOf(keys: readonly string[], typed: string, can: readonly CanBeNamed[]): string | undefined {
  const wanted = typed.trim()
  const whole =
    can.find(({ key, label, agent }) => agent !== undefined && keys.includes(key) && sameName(label, wanted)) ??
    can.find(({ key, label }) => keys.includes(key) && sameName(label, wanted))
  return whole?.key ?? keys.find((key) => key.startsWith('crew ')) ?? keys[0]
}

/** The list behind an @: what shows for what is typed so far. Who is named already is left out. */
export function choicesFor(text: string, caret: number, can: readonly CanBeNamed[], given: readonly Mention[]): { at: number; typed: string; keys: string[] } | null {
  const asks = asksFor(text, caret)
  if (!asks) return null
  // The name that is just being typed out has to stay in the list until it is taken.
  const named = new Set(given.filter((one) => one.at !== asks.at).map(({ key }) => key))
  const keys = can.filter(({ key, label }) => !named.has(key) && fits(label, asks.typed)).map(({ key }) => key)
  return keys.length === 0 ? null : { ...asks, keys }
}

/** The text with a name in the place of what was typed, and where the caret stands then. */
export function withName(text: string, at: number, caret: number, label: string): { text: string; caret: number } {
  const after = text.slice(caret)
  // A line that ends there gets one too: the caret stands behind it, and not in the next line.
  const gap = /^[^\S\r\n]/.test(after) ? '' : ' '
  return { text: `${text.slice(0, at)}@${label}${gap}${after}`, caret: at + 1 + label.length + 1 }
}

/** An @ whose list stays closed. */
export interface Closed {
  /** Where the @ stands in this text. */
  at: number
  text: string
}

/** Where that @ stands in the text as it is now, or `null` if it is gone. The two texts are the
    same up to where somebody wrote, and from there on to the end. If nothing is left of what stood
    behind it, it is as good as a new one. */
export function placeOf({ at, text: before }: Closed, now: string): number | null {
  if (before === now) return at
  const place = sameIn(at, before, now)
  if (place === null) return null
  return isBlank(now[place + 1]) && !isBlank(before[at + 1]) ? null : place
}

const isBlank = (sign: string | undefined) => sign === undefined || /\s/.test(sign)

function editSpan(before: string, now: string, caret?: number): { from: number; beforeEnd: number; nowEnd: number; delta: number } {
  const delta = now.length - before.length
  const maxFrom = caret === undefined ? Math.min(before.length, now.length) : Math.max(0, Math.min(before.length, now.length, caret - Math.max(0, delta)))
  let from = 0
  while (from < maxFrom && before[from] === now[from]) from++
  const maxTo = Math.min(before.length - from, now.length - from, caret === undefined ? Infinity : Math.max(0, now.length - caret))
  let to = 0
  while (to < maxTo && before.at(-1 - to) === now.at(-1 - to)) to++
  return { from, beforeEnd: before.length - to, nowEnd: now.length - to, delta }
}

function sameIn(at: number, before: string, now: string): number | null {
  const { from, beforeEnd, delta } = editSpan(before, now)
  if (at < from) return at
  return at >= beforeEnd ? at + delta : null
}
