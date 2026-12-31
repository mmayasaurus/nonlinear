import { useMemo, useState } from 'react'
import type { Line, Ms, SaidView } from './made-of.ts'
import { isOwn, lineAt, lineKey, saidKey, type Entry } from './words.ts'

/** So many messages are drawn at once, however many are here. */
export const MOST = 300
/** So many more come into sight at a press. */
const STEP = 100

const none: readonly Line[] = []

/** Where the drawn part begins: the newest (`null`), the very top (`'top'`), or a line that holds
    the place. Every kind of line (message, question, handoff) can hold the place. */
export type Place = null | 'top' | { key: string; at: Ms }

/** What holds the place of one line. */
export const placeOf = (line: Line): { key: string; at: Ms } => ({ key: lineKey(line), at: lineAt(line) })

/** Whether the owner has written something since. Older messages that came in above say nothing
    about that. */
export function wroteSince(before: readonly Line[], now: readonly Line[]): boolean {
  const there = new Set(before.map(lineKey))
  // The newest that is still there. The last one may have been put in the trash.
  const from = now.findLastIndex((line) => there.has(lineKey(line)))
  return from >= 0 && now.slice(from + 1).some((line) => 'said' in line && isOwn(line.said))
}

/** When the line that held the place is gone from `now`, re-anchor to the nearest line from
    `before` that is still there, so the reader stays put even when lines share a timestamp. */
export function nearestPlace(before: readonly Line[], now: readonly Line[], from: Place): Place {
  if (from === null || from === 'top') return from
  if (now.some((line) => lineKey(line) === from.key)) return from
  const was = before.findIndex((line) => lineKey(line) === from.key)
  if (was < 0) return from
  const still = new Set(now.map(lineKey))
  for (let d = 1; was + d < before.length || was - d >= 0; d++) {
    const after = before[was + d]
    if (after && still.has(lineKey(after))) return placeOf(after)
    const earlier = before[was - d]
    if (earlier && still.has(lineKey(earlier))) return placeOf(earlier)
  }
  return from
}

/** Where the newest ones begin. That goes on in steps, and not with every message: if a long talk
    begins with another message, all of it is drawn anew. */
const lastOf = (lines: readonly Line[]) => Math.max(0, Math.ceil((lines.length - MOST) / STEP) * STEP)

/** The part of the lines that is drawn: `at` is where it begins. Nothing for `from`: the newest. */
export function partOf(lines: readonly Line[], from: Place): { at: number; hasLater: boolean } {
  const last = lastOf(lines)
  if (from === null) return { at: last, hasLater: false }
  if (from === 'top') return { at: 0, hasLater: MOST < lines.length }
  const found = lines.findIndex((line) => lineKey(line) === from.key)
  if (found >= 0) {
    const at = Math.min(last, found)
    return { at, hasLater: at + MOST < lines.length }
  }
  // The line that held the place is gone: stay at the nearest surviving line by time.
  const next = lines.findIndex((line) => lineAt(line) >= from.at)
  const at = next < 0 ? last : Math.min(last, nearestByTime(lines, next, from.at))
  return { at, hasLater: at + MOST < lines.length }
}

function nearestByTime(lines: readonly Line[], next: number, target: Ms): number {
  if (next === 0) return 0
  const before = lines[next - 1]
  const after = lines[next]
  if (!before || !after) return next
  return target - lineAt(before) < lineAt(after) - target ? next - 1 : next
}

const number = (post: SaidView) => 'comment' in post.id ? post.id.comment : post.id.message

/** The cursor follows message numbers, even when a clock change put the middle of a run
    outside the drawn slice. Sort once for the whole page, not on every scroll. */
export function unreadFrom(lines: readonly Line[], first: string): readonly SaidView[] {
  const posts = lines.flatMap((line) => 'said' in line && !isOwn(line.said) ? [line.said] : [])
    .sort((a, b) => number(a) - number(b))
  const index = posts.findIndex((post) => saidKey(post.id) === first)
  return index < 0 ? [] : posts.slice(index)
}

/** The newest message in `lines` that is actually displayed in the viewport and newer than
    `already`. Answers grouped above the viewport aren't marked seen until they come into sight. */
export function seenUpTo(
  lines: readonly Line[],
  shown: readonly Entry[],
  already: { key: string; at: Ms } | null,
  isVisible: (key: string, foldedParent?: string) => boolean,
  unread?: readonly SaidView[],
): SaidView | null {
  const lastLine = lines.findLast((line) => 'said' in line)
  if (!lastLine || !('said' in lastLine)) return null
  if (!unread && already && saidKey(lastLine.said.id) === already.key) return null

  const after = already === null ? -1 : lines.findIndex((line) => 'said' in line && saidKey(line.said.id) === already.key)
  const rendered = new Map<string, string | undefined>()
  for (const entry of shown) {
    if (entry.is !== 'talk') continue
    rendered.set(entry.key, undefined)
    const folded = entry.said.settled === null ? undefined : entry.key
    for (const answer of entry.answers) rendered.set(saidKey(answer.id), folded)
  }

  // A room cursor covers every earlier message. Don't skip an unseen page
  // or a reply that was grouped under a much older message.
  if (unread) {
    let seen = null
    for (const post of unread) {
      const key = saidKey(post.id)
      if (already && number(post) <= Number(already.key.slice(1))) continue
      if (!rendered.has(key) || !isVisible(key, rendered.get(key))) break
      seen = post
    }
    return seen
  }
  for (let i = lines.length - 1; i > after; i--) {
    const line = lines[i]
    if (!line || !('said' in line)) continue
    const key = saidKey(line.said.id)
    if (already && after < 0 && (line.said.at < already.at || key === already.key)) continue
    if (!rendered.has(key)) continue
    if (isVisible(key, rendered.get(key))) return line.said
  }
  return null
}

/** What of a room is in sight. As long as somebody is at the end it goes along with what comes.
    Whoever has scrolled up keeps what is there, and goes on to both sides with a press.

    `wrote` counts how often the owner has written something: they are at the end again then. */
export function useInSight(all: readonly Line[] = none) {
  const [from, setFrom] = useState<Place>(null)
  const [now, setNow] = useState({ all, wrote: 0 })
  if (now.all !== all) {
    const nextFrom = nearestPlace(now.all, all, from)
    if (nextFrom !== from) setFrom(nextFrom)
    setNow({ all, wrote: now.wrote + (wroteSince(now.all, all) ? 1 : 0) })
  }
  const { at, hasLater } = partOf(all, from)
  const lines = useMemo(() => all.slice(at, at + MOST), [all, at])
  const newest = useMemo((): SaidView | undefined => {
    const line = lines.findLast((one) => 'said' in one)
    return line && 'said' in line ? line.said : undefined
  }, [lines])
  /** Holds the place at `to`, whatever kind of line stands there. */
  const goTo = (to: number) => {
    const line = all[to]
    setFrom(line ? placeOf(line) : null)
  }
  return {
    lines,
    newest,
    goTo,
    wrote: now.wrote,
    hasEarlier: at > 0,
    hasLater,
    /** Says whether there were any here. */
    earlier: (): boolean => {
      if (at > 0) goTo(Math.max(0, at - STEP))
      else setFrom('top')
      return at > 0
    },
    later: () => { goTo(Math.min(lastOf(all), at + STEP)) },
    /** Somebody came to the end, or left it. */
    follow: (isAtEnd: boolean) => {
      if (isAtEnd) setFrom(null)
      else if (from === null) goTo(at)
    },
  }
}
