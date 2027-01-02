import { toast } from '../../parts/toast.tsx'
import { useBasics, useStore } from '../../store/hooks.tsx'
import type { GiveTo } from './holder.tsx'

/** What happened to an issue that the owner gave an agent. */
export const givenTo = (to: string, id: string, onShift: boolean) =>
  onShift ? `${to} has ${id} now.` : `${id} is reserved for ${to}.`

export function useGive(): GiveTo {
  const { crew } = useBasics()
  const store = useStore()
  return (id, to, from) => {
    const agent = crew.find(({ name }) => name === to)
    const next = agent?.id ?? null
    if (next === null) return
    return store.call({ owner: { end_claim: { id, move_to: next, had: from } } }).then(
      () => { toast({ text: givenTo(to, id, agent?.on_shift ?? false) }) },
      () => {
        // The window says what was refused, and why.
      },
    )
  }
}
