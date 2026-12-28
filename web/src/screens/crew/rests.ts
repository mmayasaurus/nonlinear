import { useLayoutEffect, useRef } from 'react'
import { restKeys } from '../../parts/hanging.ts'

/** For a line whose button becomes another one in the same place, as "Add hooks…" becomes "Take
    away": the focus stays there, so a second Enter that was meant for the first button would
    press the second. The keys rest whenever `what` changes, which says what the button is.
    A press with the pointer is held back by itself. */
export function useRestsWhenItChanges(what: string) {
  const before = useRef(what)
  useLayoutEffect(() => {
    if (before.current === what) return
    before.current = what
    restKeys()
  }, [what])
}
