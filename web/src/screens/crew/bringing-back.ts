import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import type { Sending } from '../../parts/drafts.ts'
import { useStore, useUnsaved } from '../../store/hooks.tsx'
import type { Op } from '../../wire/Op.ts'
import type { RetiredView } from '../../wire/RetiredView.ts'

/** Whom a call brings back, by number. */
function broughtBack(op: Op): number | undefined {
  if (typeof op !== 'object' || !('owner' in op) || typeof op.owner !== 'object' || !('put_back' in op.owner)) return undefined
  const [one] = op.owner.put_back
  return one?.kind === 'crew' ? Number(one.id) : undefined
}

/** Bringing back those who are retired. Each has a line and an answer of its own, and what
    becomes of a call stands in the store. Kept here is only who is back already while the list
    doesn't say so yet. */
export function useBringingBack(retired: readonly RetiredView[]): { bringingBack: Record<number, Sending>; bringBack: (id: number) => void } {
  const store = useStore()
  const calls = useUnsaved()
  const [back, setBack] = useState<readonly number[]>([])
  const isRetired = useMemo(() => new Set(retired.map(({ id }) => id)), [retired])
  // Whoever is retired again later begins anew.
  if (back.some((id) => !isRetired.has(id))) setBack(back.filter((id) => isRetired.has(id)))

  // Each no stands on a line here, or is dropped below.
  useLayoutEffect(() => store.showsItself(({ op, needsYou }) => needsYou && broughtBack(op) !== undefined), [store])
  // Somebody else has brought them back meanwhile: the no is about nothing any more.
  useEffect(() => {
    for (const { op, needsYou, drop } of calls) {
      const id = broughtBack(op)
      if (needsYou && id !== undefined && !isRetired.has(id)) drop()
    }
  }, [calls, isRetired])

  const bringingBack: Record<number, Sending> = {}
  for (const id of back) bringingBack[id] = { isSaving: true, refused: undefined }
  for (const { op, needsYou, says } of calls) {
    const id = broughtBack(op)
    if (id !== undefined) bringingBack[id] = { isSaving: !needsYou, refused: needsYou ? says : undefined }
  }
  const bringBack = (id: number) => {
    // Asked anew: a second press can come before anything is drawn.
    const mine = store.unsaved().filter((one) => one.before === undefined && broughtBack(one.op) === id)
    if (back.includes(id) || mine.some(({ needsYou }) => !needsYou)) return
    for (const { drop } of mine) drop()
    store.send({ owner: { put_back: [{ kind: 'crew', id: String(id) }] } }, () => {
      setBack((now) => [...now, id])
    }).answer.catch(() => {
      // The line of that agent says it, or the window if the page is gone.
    })
  }
  return { bringingBack, bringBack }
}
