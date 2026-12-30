import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import type { Sending } from '../../parts/drafts.ts'
import { useStore, useUnsaved } from '../../store/hooks.tsx'
import type { Op } from '../../wire/Op.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { RetiredView } from '../../wire/RetiredView.ts'
import type { TrashId } from '../../wire/TrashId.ts'
import { useUndoing } from '../shell/undoing.tsx'

const ofOwner = (op: Op) => (typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' ? op.owner : undefined)
const numberOf = (one: TrashId | undefined) => (one?.kind === 'crew' ? Number(one.id) : undefined)

/** Whom a call brings back, by number. */
function broughtBack(op: Op): number | undefined {
  const owner = ofOwner(op)
  return owner && 'put_back' in owner ? numberOf(owner.put_back[0]) : undefined
}

/** Whom a call retires, by number. */
function whomRetired(op: Op): number | undefined {
  const owner = ofOwner(op)
  return owner && 'trash' in owner ? numberOf(owner.trash[0]) : undefined
}

/** Somebody else can retire an agent in the same moment. The no to the second one is about
    nothing any more, because what was wanted has happened. So nobody is told of it. */
export function useRetiredOnce(crew: readonly CrewView[]) {
  const store = useStore()
  const calls = useUnsaved()
  useLayoutEffect(() => store.showsItself(({ op, needsYou }) => {
    const id = whomRetired(op)
    return needsYou && id !== undefined && store.basics()?.crew.some((one) => one.id === id) === false
  }), [store])
  useEffect(() => {
    for (const { op, needsYou, drop } of calls) {
      const id = whomRetired(op)
      if (needsYou && id !== undefined && !crew.some((one) => one.id === id)) drop()
    }
  }, [calls, crew])
}

/** Bringing back those who are retired. Each has a line and an answer of its own, and what
    becomes of a call stands in the store. Kept here is only who is back already while the list
    doesn't say so yet. */
export function useBringingBack(retired: readonly RetiredView[]): { bringingBack: Record<number, Sending>; bringBack: (id: number) => void } {
  const store = useStore()
  const undoing = useUndoing()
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
    const name = retired.find((one) => one.id === id)?.name ?? 'An agent'
    // A no is said by the line of that agent, or by the window if the page is gone.
    undoing.sent(store.send({ owner: { put_back: [{ kind: 'crew', id: String(id) }] } }, (came) => {
      setBack((now) => [...now, id])
      undoing.noted(came?.events ?? [], [], `${name} is back in the crew.`)
    }).answer)
  }
  return { bringingBack, bringBack }
}
