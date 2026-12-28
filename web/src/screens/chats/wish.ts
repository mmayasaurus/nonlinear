import { useEffect, useEffectEvent, useState } from 'react'
import type { Sending } from '../../parts/drafts.ts'
import type { Tuning } from '../../wire/Tuning.ts'

/** What the server keeps of how a chat is set. It takes both in one call, and always all of it. */
export interface ChatSet {
  tuning: Tuning
  instructions: string
}

interface Wish extends ChatSet {
  /** What went out of it, what the server had at that moment, and whether it said yes. */
  sent?: { set: ChatSet; had: ChatSet; isTaken: boolean }
}

/** A no, with what it was about. */
export interface NoToWish {
  says: string
  about: ChatSet
}

const names = (...all: Tuning[]) => new Set(all.flatMap((tuning) => Object.keys(tuning)))

export const isSameTuning = (one: Tuning, other: Tuning) => [...names(one, other)].every((name) => one[name] === other[name])
const isSameSet = (one: ChatSet, other: ChatSet) => one.instructions === other.instructions && isSameTuning(one.tuning, other.tuning)

/** What is left of a wish after a no: what the server has, with what was set since. */
export function sinceThen(has: ChatSet, refused: ChatSet, now: ChatSet): ChatSet {
  const tuning: Tuning = {}
  for (const name of names(has.tuning, refused.tuning, now.tuning)) {
    const value = (now.tuning[name] === refused.tuning[name] ? has : now).tuning[name]
    if (value !== undefined) tuning[name] = value
  }
  return { tuning, instructions: now.instructions === refused.instructions ? has.instructions : now.instructions }
}

/** How a chat is set, as whoever sits here wants it. It shows at once, and stays until the server
    has just that. One change goes out at a time, and always as it is then: what is set while one
    is on its way goes out after it. If the server says no, only that change goes back.

    `has` is what the server has, and `of` is which model that is for: another one has other
    settings. `send` calls `then` once the server took this. */
export function useWish(has: ChatSet, of: string, saving: Sending | undefined, send: (set: ChatSet, then: () => void) => void) {
  const [wish, setWish] = useState<Wish | null>(null)
  const [no, setNo] = useState<NoToWish | null>(null)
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
      if (!isSameSet(wish, sent.set)) setWish({ tuning: wish.tuning, instructions: wish.instructions })
      // A yes can be here before the chat as it is now.
      else if (isSameSet(wish, has) || !isSameSet(has, sent.had)) setWish(null)
    } else if (saving?.refused !== undefined) {
      const rest = sinceThen(has, sent.set, wish)
      setNo({ says: saving.refused, about: sent.set })
      setWish(isSameSet(rest, has) ? null : rest)
    }
  }

  const goOut = useEffectEvent(() => {
    if (!wish) return
    const set: ChatSet = { tuning: wish.tuning, instructions: wish.instructions }
    const out = { set, had: has, isTaken: false }
    setWish({ ...set, sent: out })
    send(set, () => {
      setWish((now) => (now?.sent?.set === set ? { ...now, sent: { ...now.sent, isTaken: true } } : now))
      // Saved after all, from the list of what isn't saved.
      setNo((now) => (now?.about === set ? null : now))
    })
  })
  const isWaiting = wish !== null && !sent && !isSaving
  useEffect(() => {
    // Right after this turn, and also if the chat is gone by then: what was set is sent.
    if (isWaiting) queueMicrotask(goOut)
  }, [isWaiting])

  const now: ChatSet = wish ?? has
  return {
    tuning: now.tuning,
    instructions: now.instructions,
    no,
    /** The server has all of it. */
    isSettled: wish === null,
    letGo: () => { setNo(null) },
    /** Another value for some of it, over what is wanted by now. */
    want: (to: (now: ChatSet) => Partial<ChatSet>) => {
      setNo(null)
      setWish((before) => ({ ...(before ?? has), ...to(before ?? has) }))
    },
  }
}
