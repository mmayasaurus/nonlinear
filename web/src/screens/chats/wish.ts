import { useEffect, useEffectEvent, useState } from 'react'
import type { Sending } from '../../parts/drafts.ts'
import type { Tuning } from '../../wire/Tuning.ts'

/** What the server keeps of how a chat is set. It takes both in one call, and always all of it. */
export interface ChatSet {
  tuning: Tuning
  instructions: string
}

interface Wish<T> {
  now: T
  /** What went out of it, what the server had at that moment, and whether it said yes. */
  sent?: { it: T; had: T; isTaken: boolean }
}

/** What a wish is about: when two of them say the same, and what is left of one after a no, from
    what the server has, what it said no to, and what is wanted by now. */
interface Kind<T> {
  isSame: (one: T, other: T) => boolean
  sinceThen: (has: T, refused: T, now: T) => T
}

const names = (...all: Tuning[]) => new Set(all.flatMap((tuning) => Object.keys(tuning)))

export const isSameTuning = (one: Tuning, other: Tuning) => [...names(one, other)].every((name) => one[name] === other[name])
export const isSameSet = (one: ChatSet, other: ChatSet) => one.instructions === other.instructions && isSameTuning(one.tuning, other.tuning)

/** What is left of all settings after a no: what the server has, with what was set since. */
export function sinceThen(has: ChatSet, refused: ChatSet, now: ChatSet): ChatSet {
  const tuning: Tuning = {}
  for (const name of names(has.tuning, refused.tuning, now.tuning)) {
    const value = (now.tuning[name] === refused.tuning[name] ? has : now).tuning[name]
    if (value !== undefined) tuning[name] = value
  }
  return { tuning, instructions: now.instructions === refused.instructions ? has.instructions : now.instructions }
}

/** All settings of a chat, and with them its instructions. */
export const settings: Kind<ChatSet> = { isSame: isSameSet, sinceThen }

/** What a chat has, as whoever sits here wants it. It shows at once, and stays until the server
    has just that. One change goes out at a time, and always as it is then: what is set while one
    is on its way goes out after it. If the server says no, or somebody lets go of a change, only
    that one goes back.

    `has` is what the server has, and `of` is which model that is for: another one has other
    settings. `send` calls `then` once the server took this. */
export function useWish<T>({ isSame, sinceThen: rest }: Kind<T>, has: T, of: string, saving: Sending | undefined, send: (it: T, then: () => void) => void) {
  const [wish, setWish] = useState<Wish<T> | null>(null)
  /** A no, with what it was about. */
  const [no, setNo] = useState<{ says: string; about: T } | null>(null)
  const [was, setWas] = useState(of)
  if (was !== of) {
    setWas(of)
    setWish(null)
    setNo(null)
  }
  const isSaving = saving?.isSaving ?? false
  const sent = wish?.sent
  if (sent && !isSaving) {
    if (sent.isTaken) {
      if (!isSame(wish.now, sent.it)) setWish({ now: wish.now })
      // A yes can be here before the chat as it is now.
      else if (isSame(wish.now, has) || !isSame(has, sent.had)) setWish(null)
    } else {
      // A no, or somebody let go of it in the list of what isn't saved. Then no answer ever comes.
      const left = rest(has, sent.it, wish.now)
      if (saving?.refused !== undefined) setNo({ says: saving.refused, about: sent.it })
      setWish(isSame(left, has) ? null : { now: left })
    }
  }

  const goOut = useEffectEvent(() => {
    if (!wish) return
    const out = { it: wish.now, had: has, isTaken: false }
    setWish({ now: wish.now, sent: out })
    send(out.it, () => {
      setWish((before) => (before?.sent === out ? { ...before, sent: { ...out, isTaken: true } } : before))
      // Saved after all, from the list of what isn't saved.
      setNo((before) => (before?.about === out.it ? null : before))
    })
  })
  const isWaiting = wish !== null && !sent && !isSaving
  useEffect(() => {
    // Right after this turn, and also if the chat is gone by then: what was set is sent.
    if (isWaiting) queueMicrotask(goOut)
  }, [isWaiting])

  return {
    now: wish ? wish.now : has,
    no,
    /** The server has all of it. */
    isSettled: wish === null,
    letGo: () => { setNo(null) },
    /** Something else, made of what is wanted by now. */
    want: (to: (now: T) => T) => {
      setNo(null)
      setWish((before) => ({ ...before, now: to(before ? before.now : has) }))
    },
  }
}
