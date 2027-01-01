import { pageAddress } from '../../parts/link.tsx'
import { useSyncExternalStore } from 'react'
import { toast } from '../../parts/toast.tsx'

// What somebody typed in a file that may hold passwords, and that isn't in the file yet. It is only
// here, in the memory of this window, by file. It is never a draft: those are in the database, and
// in every backup of it. So a store has no part in this, and is only given what is saved.

export interface WrittenKeys {
  /** What the file is called. */
  name: string
  text: string
  /** What was in the file at the first letter. */
  from: string
  /** Whether the file as it was is kept in the history, once this is saved. */
  keepsOld: boolean
}

const all = new Map<string, WrittenKeys>()
/** How many saves are on their way for each file. While one is, writing back what stood in the
    file before stays kept, so the finished save can't write over it. */
const inFlight = new Map<string, number>()
const heard = new Set<() => void>()
const keyOf = (folder: number, path: string) => `${String(folder)}:${path}`

let closeLast: (() => void) | undefined
/** Says what of it is only here. Never what it says. */
function say() {
  const [first, ...others] = all.values()
  if (!first) return
  closeLast?.()
  closeLast = toast({
    text: others.length === 0 ? `“${first.name}” isn’t saved` : `${String(all.size)} files that may hold passwords aren’t saved`,
    note: 'Your changes are only in this window. Save or discard them.',
    wrong: true,
    stays: true,
  })
}

/** Before a window closes, the app asks its page: see crates/app/src/leaving.rs. The store answers
    for all that it knows, and it has listened since the window opened. So this answer comes after it,
    and counts. */
function leave(event: Event) {
  const { detail } = event as CustomEvent<{ how: string; state?: string }>
  detail.state = 'needs_you'
  if (detail.how === 'begin') say()
}
/** The menu of the Mac asks for a page, and nobody took that: the window would begin anew. */
function go(event: Event) {
  if (event.defaultPrevented || !pageAddress(event)) return
  event.preventDefault()
  say()
}

function set(key: string, now: WrittenKeys | null) {
  const had = all.size > 0
  if (now) all.set(key, now)
  else all.delete(key)
  if (!had && all.size > 0) {
    window.addEventListener('nonlinear:leaving', leave)
    window.addEventListener('nonlinear:go', go)
  } else if (had && all.size === 0) {
    window.removeEventListener('nonlinear:leaving', leave)
    window.removeEventListener('nonlinear:go', go)
    closeLast?.()
  }
  for (const one of heard) one()
}

const listen = (one: () => void) => {
  heard.add(one)
  return () => {
    heard.delete(one)
  }
}

export const hasWrittenKeys = (folder: number, path: string) => all.has(keyOf(folder, path))

/** What was typed in this file and isn't saved, and the way to change that. */
export function useWrittenKeys(folder: number, path: string) {
  const key = keyOf(folder, path)
  const written = useSyncExternalStore(listen, () => all.get(key), () => all.get(key))
  return {
    written,
    /** With each letter. What the file has already is nothing to keep unless a save is on its
        way, and neither is `null`. */
    write: (now: WrittenKeys | null) => {
      set(key, now && now.text === now.from && !inFlight.has(key) ? null : now)
    },
    /** Runs a save for this text. What was typed since stays, also if it is the same as before
        the save. */
    save: async (text: string, run: () => Promise<void>) => {
      inFlight.set(key, (inFlight.get(key) ?? 0) + 1)
      let isSaved = false
      try {
        await run()
        isSaved = true
      } finally {
        const left = (inFlight.get(key) ?? 1) - 1
        if (left <= 0) inFlight.delete(key)
        else inFlight.set(key, left)
        const now = all.get(key)
        if (isSaved) {
          if (now?.text === text) set(key, null)
          else if (now) set(key, { ...now, from: text })
        } else if (now && now.text === now.from && !inFlight.has(key)) {
          set(key, null)
        }
      }
    },
  }
}
