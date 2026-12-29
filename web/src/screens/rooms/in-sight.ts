import { useMemo, useState } from 'react'
import type { Line, SaidView } from './made-of.ts'
import { isOwn, saidKey } from './words.ts'

/** So many messages are drawn at once, however many are here. */
export const MOST = 300
/** So many more come into sight at a press. */
const STEP = 100

const none: readonly Line[] = []
const keyOf = (line: Line | undefined): string | undefined => (line && 'said' in line ? saidKey(line.said.id) : undefined)

/** Whether the owner has written something since. Older messages that came in above say nothing
    about that. */
export function wroteSince(before: readonly Line[], now: readonly Line[]): boolean {
  const there = new Set(before.flatMap((line) => keyOf(line) ?? []))
  // The newest that is still there. The last one may have been put in the trash.
  const from = now.findLastIndex((line) => there.has(keyOf(line) ?? ''))
  return from >= 0 && now.slice(from + 1).some((line) => 'said' in line && isOwn(line.said))
}

/** Where the newest ones begin. That goes on in steps, and not with every message: if a long talk
    begins with another message, all of it is drawn anew. */
const lastOf = (lines: readonly Line[]) => Math.max(0, Math.ceil((lines.length - MOST) / STEP) * STEP)

/** The part of the lines that is drawn: `at` is where it begins. Nothing for `from`: the newest. */
export function partOf(lines: readonly Line[], from: string | null): { at: number; hasLater: boolean } {
  const last = lastOf(lines)
  const at = from === null ? last : Math.min(last, Math.max(0, lines.findIndex((line) => keyOf(line) === from)))
  return { at, hasLater: at + MOST < lines.length }
}

/** From here on everything that comes in above is drawn. */
const TOP = ''

/** What of a room is in sight. As long as somebody is at the end it goes along with what comes.
    Whoever has scrolled up keeps what is there, and goes on to both sides with a press.

    `wrote` counts how often the owner has written something: they are at the end again then. */
export function useInSight(all: readonly Line[] = none) {
  const [from, setFrom] = useState<string | null>(null)
  const [now, setNow] = useState({ all, wrote: 0 })
  if (now.all !== all) {
    setNow({ all, wrote: now.wrote + (wroteSince(now.all, all) ? 1 : 0) })
  }
  const { at, hasLater } = partOf(all, from)
  const lines = useMemo(() => all.slice(at, at + MOST), [all, at])
  const newest = useMemo((): SaidView | undefined => {
    const line = lines.findLast((one) => 'said' in one)
    return line && 'said' in line ? line.said : undefined
  }, [lines])
  /** The first of them that has a key: a question or a handoff can come before it. */
  const goTo = (to: number) => { setFrom(all.slice(to).map(keyOf).find((key) => key !== undefined) ?? null) }
  return {
    lines,
    newest,
    wrote: now.wrote,
    hasEarlier: at > 0,
    hasLater,
    /** Says whether there were any here. */
    earlier: (): boolean => {
      if (at > 0) goTo(Math.max(0, at - STEP))
      else setFrom(TOP)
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
