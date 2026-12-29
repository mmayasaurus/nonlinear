import { useEffect, useEffectEvent, useState } from 'react'
import type { Sending } from '../../parts/drafts.ts'
import type { Tuning } from '../../wire/Tuning.ts'

/** What the server keeps of how a chat is set. */
export interface ChatSet {
  tuning: Tuning
  instructions: string
}

/** What somebody changed of it, and nothing else. A setting that is `null` goes back to its usual.
    Without `instructions` those stay. */
export interface ChatChange {
  tuning: Tuning
  instructions?: string
}

/** How a change of one kind of thing works. */
interface Kind<T, C extends object> {
  /** Only what this change named. Another window can change the rest meanwhile. */
  waits: (has: T, had: T, change: C) => boolean
  /** What there is with this change. */
  after: (has: T, change: C) => T
  /** Both, one after the other. */
  both: (first: C, then: C) => C
}

/** Settings after a change, as the server makes them of it. */
export function changed(tuning: Tuning, change: Tuning): Tuning {
  return Object.fromEntries(Object.entries({ ...tuning, ...change }).filter(([, value]) => value !== null))
}

export const isSameTuning = (one: Tuning, other: Tuning) => Object.keys({ ...one, ...other }).every((name) => one[name] === other[name])

/** The settings of a chat, and with them its instructions. */
export const settings: Kind<ChatSet, ChatChange> = {
  waits: (has, had, change) => {
    // The fields can arrive one at a time. A third value means somebody changed it again.
    const fields = Object.entries(change.tuning).map(([name, value]) => [has.tuning[name], had.tuning[name], value ?? undefined])
    if (change.instructions !== undefined) fields.push([has.instructions, had.instructions, change.instructions])
    const missing = fields.filter(([now, , wanted]) => now !== wanted)
    return missing.length > 0 && missing.every(([now, before]) => now === before)
  },
  after: (has, change) => ({ tuning: changed(has.tuning, change.tuning), instructions: change.instructions ?? has.instructions }),
  both: (first, then) => ({ ...first, ...then, tuning: { ...first.tuning, ...then.tuning } }),
}

interface Wish<T, C> {
  /** The server said yes to these. `had`: what it had before. The yes can be here before the chat
      as it is now. */
  taken?: { it: C; had: T } | undefined
  /** On its way. */
  sent?: { it: C } | undefined
  /** What was changed since. */
  next?: C | undefined
}

/** What somebody changes in a chat. It shows at once, and stays until the server has it. One change
    goes out at a time, with nothing in it but what was changed: this window may not know yet what
    somebody else set. For the same reason all of it goes out, also what seems to be so already: the
    server knows whether anything changes by it. What is changed while one is on its way goes out
    after it. If the server says no, or somebody lets go of a change, only that one goes back.

    `has` is what the server had when this window heard of it last, and `of` is which model that is
    for: another one has other settings. `send` calls `then` once the server took this. */
export function useWish<T, C extends object>(kind: Kind<T, C>, has: T, of: string, saving: Sending | undefined, send: (it: C, then: () => void) => void) {
  const [wish, setWish] = useState<Wish<T, C>>({})
  /** A no, with what it was about. */
  const [no, setNo] = useState<{ says: string; about: C } | null>(null)
  const [was, setWas] = useState(of)
  if (was !== of) {
    setWas(of)
    setWish({})
    setNo(null)
  }
  const isSaving = saving?.isSaving ?? false
  const { taken, sent, next } = wish
  if (taken && !kind.waits(has, taken.had, taken.it)) setWish({ sent, next })
  else if (sent && !isSaving) {
    // A no, or somebody let go of it in the list of what isn't saved. Then no answer ever comes.
    if (saving?.refused !== undefined) setNo({ says: saving.refused, about: sent.it })
    setWish({ taken, next })
  }

  const goOut = useEffectEvent(() => {
    if (next === undefined) return
    const it = next
    const out = { it }
    setWish({ taken, sent: out })
    send(it, () => {
      setWish((now) => (now.sent === out ? { next: now.next, taken: { it: now.taken ? kind.both(now.taken.it, it) : it, had: now.taken?.had ?? has } } : now))
      // Saved after all, from the list of what isn't saved.
      setNo((before) => (before?.about === it ? null : before))
    })
  })
  const isWaiting = next !== undefined && !sent && !isSaving
  useEffect(() => {
    // Right after this turn, and also if the chat is gone by then: what was set is sent.
    if (isWaiting) queueMicrotask(goOut)
  }, [isWaiting])

  // With the chat gone there is no next draw to send what was waiting. The store keeps
  // changes of this chat in order. A change already due goes by the microtask above.
  const leave = useEffectEvent(() => {
    if (next !== undefined && !isWaiting) send(next, () => undefined)
  })
  useEffect(() => () => { leave() }, [])

  const open = [taken?.it, sent?.it, next].filter((one) => one !== undefined)
  return {
    now: open.reduce((there, one) => kind.after(there, one), has),
    no,
    /** What the server doesn't have yet, or this window doesn't know of it. */
    open: open.length > 0 ? open.reduce((first, then) => kind.both(first, then)) : undefined,
    letGo: () => { setNo(null) },
    want: (change: C) => {
      setNo(null)
      setWish((now) => ({ ...now, next: now.next === undefined ? change : kind.both(now.next, change) }))
    },
  }
}
