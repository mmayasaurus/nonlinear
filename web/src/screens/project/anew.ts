// A draft that somebody else writes anew while it is open here.
import { useLayoutEffect, useRef, useState } from 'react'
import { PAUSE } from '../../parts/hanging.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import type { UpdateDraft } from '../planning/made-of.ts'
import { capital, healthName } from '../planning/words.ts'

type Says = Pick<UpdateDraft, 'health' | 'text'>
const isSame = (one: Says | null, other: Says | null) => one?.text.trim() === other?.text.trim() && one?.health === other?.health

interface Now {
  draft: UpdateDraft | null
  /** What the owner has seen of it, until they go on here. */
  before: UpdateDraft | null
  /** Goes up with each change that wasn't made here. */
  changes: number
}

export function useAnew(draft: UpdateDraft | null) {
  const [now, setNow] = useState<Now>({ draft, before: null, changes: 0 })
  /** What was sent from here last. It comes back as the draft, and is nothing new then. */
  const [sent, setSent] = useState<Says | null>(null)
  if (!isSame(draft, now.draft)) {
    setNow(isSame(draft, sent) ? { ...now, draft, before: null } : { draft, before: draft && (now.before ?? now.draft), changes: now.changes + 1 })
  }
  const changed = useRef(-Infinity)
  useLayoutEffect(() => {
    // The page opens with 0. Nothing changed then.
    if (now.changes > 0) changed.current = performance.now()
  }, [now.changes])
  return {
    before: now.before,
    /** Nobody can have read by now what has just changed. A press in this moment was meant for what stood there. */
    isJustNow: () => performance.now() - changed.current < PAUSE,
    /** The owner goes on writing or choosing here. */
    onSeen: () => { setNow((one) => ({ ...one, before: null })) },
    onSent: setSent,
  }
}

/** Another health is said too: the owner may have chosen one, and it stays. */
export function anewWords(draft: UpdateDraft, before: UpdateDraft): string {
  const isOwn = draft.drafted_by === OWNER
  const health = draft.health === null || draft.health === before.health ? '' : `, and ${isOwn ? 'chose' : 'says'} “${healthName(draft.health)}”`
  return isOwn ? `You wrote this draft anew in another place${health}.` : `${capital(whoName(draft.drafted_by))} wrote this draft anew while you were here${health}.`
}
