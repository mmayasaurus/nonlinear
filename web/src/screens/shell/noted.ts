import { useCallback, useMemo } from 'react'
import { nameOfChange } from '../../store/named.ts'
import { useBasics, useField, useStore, type TellsOfEdits } from '../../store/hooks.tsx'
import type { Edit } from '../../wire/Edit.ts'
import { useUndoing } from './undoing.tsx'

// Edits that ⌘Z knows of. It hears of each one once the server has it, whenever that is: a change
// that was refused can still be saved from "Not saved", or by an answer to the question what counts.
// The first answer is over then, so it is only good for waiting.

/** For settings: what is changed there shows by itself, so nothing says it, and it is no issue.
    ⌘Z takes it back all the same. */
function useNoted(): TellsOfEdits {
  const store = useStore()
  const undoing = useUndoing()
  return useMemo(() => ({
    sent: undoing.sent,
    saved: (events, saved) => {
      const about = store.basics()
      undoing.noted(events, [], about && `${nameOfChange({ edit: [...saved] }, about)} was changed.`)
    },
  }), [store, undoing])
}

/** `edit` of the store. */
export function useNotedEdit(): (edits: Edit[]) => Promise<number[]> {
  const store = useStore()
  const { sent, saved } = useNoted()
  return useCallback((edits) => {
    const answer = store.edit(edits, saved)
    sent(answer)
    return answer
  }, [store, sent, saved])
}

/** `useField` of the store. */
export const useNotedField: typeof useField = (what, field, shown, draftName) => useField(what, field, shown, draftName, useNoted())

/** `edit` of the store for issues, where a message says what was changed, with its "Undo". What was
    refused is said by the window, with the server's own words. */
export function useSaidEdit(): (edits: Edit[], then?: () => void) => Promise<number[]> {
  const store = useStore()
  const basics = useBasics()
  const undoing = useUndoing()
  return (edits, then) => {
    const answer = store.edit(edits, (events, saved) => {
      then?.()
      const about = store.basics() ?? basics
      undoing.changed(`${nameOfChange({ edit: [...saved] }, about, store.calledNow)} was changed.`, events, saved.flatMap(({ what }) => ('issue' in what ? [what.issue] : [])))
    })
    undoing.sent(answer)
    return answer
  }
}
