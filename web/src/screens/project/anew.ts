// A draft that somebody else writes anew while it is open here.
import { useLayoutEffect, useRef, useState } from 'react'
import { PAUSE } from '../../parts/hanging.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import type { UpdateDraft } from '../planning/made-of.ts'
import { capital, healthName } from '../planning/words.ts'

type Says = Pick<UpdateDraft, 'health' | 'text'>
const isSame = (one: Says | null, other: Says | null) => one?.text.trim() === other?.text.trim() && one?.health === other?.health

export interface AnewState {
  draft: UpdateDraft | null
  /** What the owner has seen of it, until they go on here. */
  before: UpdateDraft | null
  /** What was sent from here and hasn't come back yet. Expected once. */
  sent: { says: Says | null; isGoing: boolean } | null
  /** Goes up with each change that wasn't made here. */
  changes: number
}

export function beginAnew(draft: UpdateDraft | null): AnewState {
  return { draft, before: null, sent: null, changes: 0 }
}

/** Moves the state on when another draft arrives. One's own save is expected once; after it has
    come, the same words from somebody else are a change like any other. */
export function afterDraft(prev: AnewState, draft: UpdateDraft | null): AnewState {
  if (isSame(draft, prev.draft)) return prev
  if (prev.sent !== null && isSame(draft, prev.sent.says)) {
    return { ...prev, draft, before: null, sent: null }
  }
  return {
    draft,
    before: draft && (prev.before ?? prev.draft),
    sent: prev.sent?.isGoing ? prev.sent : null,
    changes: prev.changes + 1,
  }
}

/** The owner looks at another author's draft. Nobody changed anything, but a press in this moment was still
    meant for the draft before it. */
export function otherDraft(prev: AnewState, draft: UpdateDraft | null): AnewState {
  return { ...beginAnew(draft), changes: prev.changes + 1 }
}

/** Notes what is being sent from here, so its answer isn't taken for somebody else's change. */
export function expectingSent(prev: AnewState, says: Says | null): AnewState {
  return { ...prev, sent: isSame(prev.draft, says) ? null : { says, isGoing: true } }
}

/** The save is over. `ok`: the server took it, and its answer may still come; `false`: it failed. */
export function sentDone(prev: AnewState, ok: boolean): AnewState {
  if (!prev.sent) return prev
  return { ...prev, sent: ok ? { ...prev.sent, isGoing: false } : null }
}

/** `which`: whose draft it is. */
export function useAnew(draft: UpdateDraft | null, which = '') {
  const [now, setNow] = useState<AnewState>(() => beginAnew(draft))
  const [shown, setShown] = useState(which)
  if (shown !== which) {
    setShown(which)
    setNow((prev) => otherDraft(prev, draft))
  } else if (!isSame(draft, now.draft)) setNow((prev) => afterDraft(prev, draft))
  const changed = useRef(-Infinity)
  useLayoutEffect(() => {
    // The page opens with 0. Nothing changed then.
    if (now.changes > 0) changed.current = performance.now()
  }, [now.changes])
  return {
    before: now.before,
    /** Nobody can have read by now what has just changed. A press in this moment was meant for what stood there. */
    isJustNow: () => performance.now() - changed.current < PAUSE,
    /** The owner goes on writing or choosing here, so they have seen what stands there now. */
    onSeen: () => {
      changed.current = -Infinity
      setNow((one) => ({ ...one, before: null }))
    },
    /** Notes what is sent from here, and gives back what ends it once the server answers. */
    onSent: (says: Says | null) => {
      setNow((one) => expectingSent(one, says))
      return (ok: boolean) => { setNow((one) => sentDone(one, ok)) }
    },
  }
}

/** Another health is said too: the owner may have chosen one, and it stays. */
export function anewWords(draft: UpdateDraft, before: UpdateDraft): string {
  const isOwn = draft.drafted_by === OWNER
  const health = draft.health === null || draft.health === before.health ? '' : ` and set the status to “${healthName(draft.health)}”`
  return isOwn ? `You changed this draft elsewhere${health}.` : `${capital(whoName(draft.drafted_by))} updated this draft while you had it open${health}.`
}
