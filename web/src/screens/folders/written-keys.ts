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
    note: 'What you typed there is only in this window. Save it, or throw it away.',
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
  if (event.defaultPrevented) return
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
    /** With each letter. What the file has already is nothing to keep, and neither is `null`. */
    write: (now: WrittenKeys | null) => {
      set(key, now?.text === now?.from ? null : now)
    },
    /** Once this text is saved. What was typed since stays. */
    putAway: (text: string) => {
      const now = all.get(key)
      if (now?.text === text) set(key, null)
      else if (now) set(key, { ...now, from: text })
    },
  }
}
