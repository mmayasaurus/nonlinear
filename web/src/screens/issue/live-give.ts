import { toast } from '../../parts/toast.tsx'
import { useBasics, useStore } from '../../store/hooks.tsx'
import type { GiveTo } from './holder.tsx'

export function useGive(): GiveTo {
  const { crew } = useBasics()
  const store = useStore()
  return (id, to, from) => {
    const next = crew.find(({ name }) => name === to)?.id ?? null
    if (next === null) return
    return store.call({ owner: { end_claim: { id, move_to: next, had: from } } }).then(
      () => { toast({ text: `${to} has ${id} now.` }) },
      () => {
        // The window says what was refused, and why.
      },
    )
  }
}
