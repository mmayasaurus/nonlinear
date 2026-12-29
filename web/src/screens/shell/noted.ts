import { useCallback } from 'react'
import { nameOfChange } from '../../store/named.ts'
import { useField, useSend, useStore, type Sending } from '../../store/hooks.tsx'
import type { Edit } from '../../wire/Edit.ts'
import { useUndoing } from './undoing.tsx'

// For settings: what is changed there shows by itself, so nothing says it, and it is no issue.
// ⌘Z takes it back all the same.

function useNoted() {
  const store = useStore()
  const undoing = useUndoing()
  return useCallback((answer: Promise<readonly number[]>, edits: Edit[]) => {
    const about = store.basics()
    answer.then(
      (events) => {
        undoing.noted(events, [], about && `${nameOfChange({ edit: edits }, about)} was changed.`)
      },
      () => {
        // The window says what was refused, and why.
      },
    )
    undoing.sent(answer)
  }, [store, undoing])
}

/** `edit` of the store. */
export function useNotedEdit(): (edits: Edit[]) => Promise<number[]> {
  const store = useStore()
  const noted = useNoted()
  return useCallback((edits) => {
    const answer = store.edit(edits)
    noted(answer, edits)
    return answer
  }, [store, noted])
}

/** `useField` of the store. */
export const useNotedField: typeof useField = (what, field, shown, draftName) => useField(what, field, shown, draftName, useNoted())

/** `useSend` of the store, for something new. */
export const useNotedNew = (): Sending => useSend(useUndoing().isNew)
