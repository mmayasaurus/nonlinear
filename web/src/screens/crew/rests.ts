import { useLayoutEffect, useRef } from 'react'
import { restKeys } from '../../parts/hanging.ts'
import { restPresses } from '../../parts/press.ts'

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

/** For a question whose yes is about what it shows, as the issues of an agent or the lines of a
    file: when that changes, the same button means something else. So a press or a key that was
    on its way then doesn't count, because nobody has read the new words. `shown` says all that
    the yes is about.

    A key acts when it comes up, and it may have been down already when the words changed. So
    the button of the yes gets `onPressStart={begins}`, and does nothing unless `isStill()`. */
export function useRestsForNewWords(shown: string) {
  const before = useRef(shown)
  const pressedOn = useRef<string>(undefined)
  useLayoutEffect(() => {
    if (before.current === shown) return
    before.current = shown
    restPresses()
    restKeys()
  }, [shown])
  return {
    begins: () => { pressedOn.current = shown },
    /** Whether the words are those that stood there when the press began. */
    isStill: () => pressedOn.current === shown,
  }
}
